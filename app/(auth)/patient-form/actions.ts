'use server';

import { PatientService } from '@/services/patientService';
import { StorageService } from '@/services/storageService';
import { linkContactToPatient } from '@/lib/contacts/linkContactServer';
import { Patient } from '@/types/patient';
import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';

// Helper function to calculate age at moment of consultation
function calculateEdadAlMomentoConsulta(fechaNacimiento: string, fechaInicio: string): number {
  if (!fechaNacimiento || fechaNacimiento === '') {
    return 0;
  }

  // Parse birth date
  let birthDate: Date;
  if (fechaNacimiento.includes('/')) {
    const [day, month, year] = fechaNacimiento.split('/');
    birthDate = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
  } else if (fechaNacimiento.includes('-')) {
    birthDate = new Date(fechaNacimiento);
  } else {
    return 0;
  }

  // Use fecha_inicio if available, otherwise use today's date
  let comparisonDate: Date;
  if (fechaInicio && fechaInicio !== '') {
    if (fechaInicio.includes('/')) {
      const [day, month, year] = fechaInicio.split('/');
      comparisonDate = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    } else if (fechaInicio.includes('-')) {
      comparisonDate = new Date(fechaInicio);
    } else {
      comparisonDate = new Date();
    }
  } else {
    comparisonDate = new Date();
  }

  // Calculate age
  let age = comparisonDate.getFullYear() - birthDate.getFullYear();
  const monthDiff = comparisonDate.getMonth() - birthDate.getMonth();
  
  if (monthDiff < 0 || (monthDiff === 0 && comparisonDate.getDate() < birthDate.getDate())) {
    age--;
  }

  return age;
}

export async function createPatient(formData: FormData) {
  let createdPatientId: string | undefined;
  try {
    // Handle signature upload if present
    let signatureUrl = null;
    const signatureData = formData.get('firma_digital') as string;
    
    // Handle document uploads - will be processed after patient creation
    let documentUrls: string[] = [];
    const documentFiles = formData.getAll('documentos') as any[];
    
    // Compute edad early for conditional minor logic
    const edadForm = formData.get('edad') as string;
    const edad = edadForm ? parseInt(edadForm) : undefined;
    const fechaNacimiento = formData.get('fecha_nacimiento') as string;
    const fechaInicio = formData.get('fecha_inicio') as string;
    
    // Create patient first to get ID for file uploads
    const tempPatientData: Omit<Patient, 'paciente_id'> = {
      nombre_completo: formData.get('nombre_completo') as string,
        tipo_identificacion: formData.get('tipo_identificacion') as Patient['tipo_identificacion'],
        otro_tipo_identificacion: formData.get('otro_tipo_identificacion') as string || undefined,
        numero_identidad: formData.get('numero_identidad') as string,
        fecha_nacimiento: fechaNacimiento,
        edad: edad,
        edad_al_momento_consulta: calculateEdadAlMomentoConsulta(fechaNacimiento, fechaInicio),
        representante_legal: formData.get('representante_legal') as string || undefined,
        parentesco: formData.get('parentesco') as Patient['parentesco'] || undefined,
        otro_parentesco: formData.get('otro_parentesco') as string || undefined,
        rep_tipo_identificacion: formData.get('rep_tipo_identificacion') as Patient['rep_tipo_identificacion'] || undefined,
        rep_otro_tipo_identificacion: formData.get('rep_otro_tipo_identificacion') as string || undefined,
        rep_numero_identidad: formData.get('rep_numero_identidad') as string || undefined,
        rep_celular: formData.get('rep_celular') as string || undefined,
        codigopaisrepresentante: formData.get('codigopaisrepresentante') as string || undefined,
        
        // Additional fields for minors
        apodo: formData.get('apodo') as Patient['apodo'] || undefined,
        enfermedades_sistemicas_texto: formData.get('enfermedades_sistemicas_texto') as Patient['enfermedades_sistemicas_texto'] || undefined,
        pediatra_otorrinolaringologo: formData.get('pediatra_otorrinolaringologo') as Patient['pediatra_otorrinolaringologo'] || undefined,
        pediatra: formData.get('pediatra') as Patient['pediatra'] || undefined,
        psicologo: formData.get('psicologo') as Patient['psicologo'] || undefined,
        otro_medico: formData.get('otro_medico') as Patient['otro_medico'] || undefined,
        frecuencia_cepillado_detalle: formData.get('frecuencia_cepillado_detalle') as Patient['frecuencia_cepillado_detalle'] || undefined,
        cepillado_acompanado: formData.get('cepillado_acompanado') as Patient['cepillado_acompanado'] || undefined,
        
        // Additional minor-specific fields
        peso: formData.get('peso') ? parseFloat(formData.get('peso') as string) : undefined,
        talla: formData.get('talla') ? parseFloat(formData.get('talla') as string) : undefined,
        tipo_alimentacion: formData.get('tipo_alimentacion') as Patient['tipo_alimentacion'] || undefined,
        momentos_azucar: formData.get('momentos_azucar') as Patient['momentos_azucar'] || undefined,
        
        sexo: formData.get('sexo') as Patient['sexo'],
        otro_genero: formData.get('otro_genero') as string || undefined,
        tipo_sangre: formData.get('tipo_sangre') as Patient['tipo_sangre'],
        telefono: formData.get('telefono') as string || undefined,
        codigopais: formData.get('codigopais') as string || undefined,
        direccion: formData.get('direccion') as string,
        escolaridad: formData.get('escolaridad') as string,
        estado_civil: (edad < 18 ? 'Desconocido' : formData.get('estado_civil') as Patient['estado_civil']) || 'Desconocido',
        email: formData.get('email') as string || undefined,
        trabajo: edad < 18 ? undefined : (formData.get('trabajo') as string || undefined),
        contacto_emergencia: edad < 18 ? '' : (formData.get('contacto_emergencia') as string),
        contacto_telefono: edad < 18 ? '' : (formData.get('contacto_telefono') as string),
        codigopaisemergencia: formData.get('codigopaisemergencia') as string || undefined,
        medico_cabecera: formData.get('medico_cabecera') as string || undefined,
        doctor: formData.get('doctor') as Patient['doctor'],
        otro_doctor: formData.get('otro_doctor') as string || undefined,
        fecha_inicio: fechaInicio,
        seguro: formData.get('seguro') as Patient['seguro'],
        otro_seguro: formData.get('otro_seguro') as string || undefined,
        poliza: formData.get('poliza') as string || undefined,
        contacto: formData.get('contacto') as string || undefined,
        enfermedades: formData.get('enfermedades') as string,
        alergias: formData.get('alergias') as string,
        medicamentos: formData.get('medicamentos') as string,
        hospitalizaciones: formData.get('hospitalizaciones') as string,
        cirugias: formData.get('cirugias') as string,
        embarazo: edad < 18 ? undefined : (formData.get('embarazo') as Patient['embarazo'] || undefined),
        semanas_embarazo: formData.get('semanas_embarazo') ? parseInt(formData.get('semanas_embarazo') as string) : undefined,
        medicamentos_embarazo: formData.get('medicamentos_embarazo') as string || undefined,
        antecedentes_familiares: formData.get('antecedentes_familiares') as string,
        vacunas: formData.get('vacunas') as string || undefined,
        observaciones_medicas: formData.get('observaciones_medicas') as string || undefined,
        fuma: edad < 18 ? 'no' : (formData.get('fuma') as Patient['fuma'] || 'no'),
        fuma_cantidad: formData.get('fuma_cantidad') ? parseInt(formData.get('fuma_cantidad') as string) : undefined,
        fuma_frecuencia: formData.get('fuma_frecuencia') as Patient['fuma_frecuencia'] || undefined,
        alcohol: edad < 18 ? 'no' : (formData.get('alcohol') as Patient['alcohol'] || 'no'),
        alcohol_frecuencia: formData.get('alcohol_frecuencia') as Patient['alcohol_frecuencia'] || undefined,
        drogas: edad < 18 ? 'no' : (formData.get('drogas') as Patient['drogas'] || 'no'),
        tipo_droga: formData.get('tipo_droga') as string || undefined,
        drogas_frecuencia: formData.get('drogas_frecuencia') as Patient['drogas_frecuencia'] || undefined,
        cafe: formData.get('cafe') as Patient['cafe'],
        cantidad_tazas: formData.get('cantidad_tazas') ? parseInt(formData.get('cantidad_tazas') as string) : undefined,
        cafe_frecuencia: formData.get('cafe_frecuencia') as Patient['cafe_frecuencia'] || undefined,
        objetos: formData.get('objetos') as Patient['objetos'],
        morder: formData.get('morder') as string || undefined,
        hielo: formData.get('hielo') as Patient['hielo'],
        boca: formData.get('boca') as Patient['boca'],
        refrescos: formData.get('refrescos') as Patient['refrescos'],
        dulces: formData.get('dulces') as Patient['dulces'],
        pegajosos: formData.get('pegajosos') as Patient['pegajosos'],
        azucarados: formData.get('azucarados') as Patient['azucarados'],
        obs: formData.get('obs') as string || undefined,
        visitas_dentista: formData.get('visitas_dentista') as string || undefined,
        obsgen: formData.get('obsgen') as string || undefined,
        motivo: formData.get('motivo') as string,
        historial: formData.get('historial') as string || undefined,
        encias: formData.get('encias') as Patient['encias'],
        sangrado_encia: formData.get('sangrado_encia') as string || undefined,
        dolor: formData.get('dolor') as Patient['dolor'],
        dolor_masticar: formData.get('dolor_masticar') as string || undefined,
        dolor_cabeza: formData.get('dolor_cabeza') as Patient['dolor_cabeza'],
        dolor_cabeza_detalle: formData.get('dolor_cabeza_detalle') as string || undefined,
        chasquidos: formData.get('chasquidos') as Patient['chasquidos'],
        chasquidos_mandibulares: formData.get('chasquidos_mandibulares') as string || undefined,
        dolor_oido: formData.get('dolor_oido') as Patient['dolor_oido'],
        dolor_oido_detalle: formData.get('dolor_oido_detalle') as string || undefined,
        suction_digital: formData.get('suction_digital') as Patient['suction_digital'],
        ortodoncia: formData.get('ortodoncia') as Patient['ortodoncia'],
        orto_finalizado: formData.get('orto_finalizado') as Patient['orto_finalizado'] || undefined,
        orto_motivo_no_finalizado: formData.get('orto_motivo_no_finalizado') as string || undefined,
        reaccion_adversa_anestesico: formData.get('reaccion_adversa_anestesico') as Patient['reaccion_adversa_anestesico'],
        tipo_reaccion: formData.get('tipo_reaccion') as string || undefined,
        experiencia_traumatica: formData.get('experiencia_traumatica') as Patient['experiencia_traumatica'],
        que_sucedio: formData.get('que_sucedio') as string || undefined,
        protesis: edad < 18 ? 'no' : (formData.get('protesis') as Patient['protesis'] || 'no'),
        protesis_tipo: formData.get('protesis_tipo') as Patient['protesis_tipo'] || undefined,
        protesis_nocturno: formData.get('protesis_nocturno') as Patient['protesis_nocturno'] || undefined,
        sensibilidad: formData.get('sensibilidad') as Patient['sensibilidad'],
        tipo_sensibilidad: formData.get('tipo_sensibilidad') as Patient['tipo_sensibilidad'] || undefined,
        bruxismo: formData.get('bruxismo') as Patient['bruxismo'],
        tipo_bruxismo: formData.get('tipo_bruxismo') as Patient['tipo_bruxismo'] || undefined,
        ultima_limpieza: formData.get('ultima_limpieza') as string || undefined,
        f_cepillado: parseInt(formData.get('f_cepillado') as string),
        tipocepillo: formData.get('tipocepillo') as string || undefined,
        pastadental: formData.get('pastadental') as string,
        cambio_cepillo: formData.get('cambio_cepillo') as string,
        hilo_dental: formData.get('hilo_dental') as Patient['hilo_dental'],
        enjuague_bucal: formData.get('enjuague_bucal') as Patient['enjuague_bucal'],
        tipo_enjuague_bucal: formData.get('tipo_enjuague_bucal') as string || undefined,
        tratamiento: formData.get('tratamiento') as string || undefined,
        documentos: [], // Will be updated after file uploads
        observaciones_plan: formData.get('observaciones_plan') as string || undefined,
        observaciones_generales: formData.get('observaciones_generales') as string || undefined,
        firma_digital: '', // Will be updated with URL after upload
      };

      // Enum select columns have CHECK constraints like
      // CHECK (ortodoncia IN ('no', 'si')), and an untouched "Seleccionar"
      // option submits ''. Mirror updatePatient's enum defense: any empty
      // selection falls back to 'no' so the insert can never fail with a
      // 23514 check violation.
      const record = tempPatientData as unknown as Record<string, unknown>;
      const enumSelectFields = [
        'cafe', 'objetos', 'hielo', 'boca', 'refrescos', 'dulces', 'pegajosos',
        'azucarados', 'encias', 'dolor', 'dolor_cabeza', 'chasquidos',
        'dolor_oido', 'suction_digital', 'ortodoncia', 'sensibilidad',
        'bruxismo', 'hilo_dental', 'enjuague_bucal',
      ];
      for (const field of enumSelectFields) {
        if (record[field] === '') {
          record[field] = 'no';
        }
      }

      // Calculate pregnancy status if applicable
      if (tempPatientData.embarazo === 'si' && tempPatientData.fecha_inicio && tempPatientData.semanas_embarazo) {
        // Import the pregnancy utils function
        const { updatePregnancyStatus } = await import('@/utils/pregnancyUtils');
        const updatedPatientData = updatePregnancyStatus(tempPatientData);
        Object.assign(tempPatientData, updatedPatientData);
      }

      // Create patient first to get ID for file uploads
      const { userId } = await auth();
      const patient = await PatientService.createPatient(tempPatientData, userId);

      // Attach the contact picked in the Teléfono field. Best effort: a failed
      // link must never lose the patient that was just created.
      const linkContactId = formData.get('link_contact_id') as string;
      if (linkContactId && patient.paciente_id) {
        try {
          await linkContactToPatient(linkContactId, patient.paciente_id);
        } catch (linkError) {
          console.error('Error linking contact to new patient:', linkError);
        }
      }

      // Upload documents with patient ID
      // Only process document upload if files are actually provided
      if (documentFiles.length > 0 && documentFiles[0] && documentFiles[0].name && documentFiles[0].size > 0) {
        try {
          documentUrls = await StorageService.uploadDocuments(documentFiles, patient.paciente_id);
          
          // Update patient with document URLs
          await PatientService.updatePatient(patient.paciente_id!, { documentos: documentUrls });
        } catch (docError) {
          console.error('Error uploading documents:', docError);
        }
      }
      
      // Upload signature with patient ID
      if (signatureData && signatureData.startsWith('data:image')) {
        try {
          signatureUrl = await StorageService.uploadSignature(
            signatureData, 
            patient.paciente_id
          );
          
          if (signatureUrl) {
            await PatientService.updatePatient(patient.paciente_id!, { firma_digital: signatureUrl });
          }
        } catch (uploadError) {
          console.error('Error uploading signature:', uploadError);
        }
      }
      
      // Remember the created patient so the redirect can run after the
      // try/catch (redirect() aborts control flow by throwing a
      // NEXT_REDIRECT digest error).
      createdPatientId = patient.paciente_id;
    } catch (error) {
      console.error('Error creating patient:', error);
      console.error('Error details:', {
        message: error.message,
        code: error?.code,
        details: error?.details,
        hint: error?.hint,
        stack: error?.stack
      });
      // You might want to redirect to an error page or handle the error differently
      throw error;
    }

    // Redirect to menu-navegacion with patient context. MUST stay outside the
    // try/catch: redirect() aborts control flow by throwing a NEXT_REDIRECT
    // digest error, and a catch would log a successful save as a failure.
    if (!createdPatientId) {
      throw new Error('Patient creation returned no id');
    }
    redirect(`/menu-navegacion?id=${encodeURIComponent(createdPatientId)}`);
}
