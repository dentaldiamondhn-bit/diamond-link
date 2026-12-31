// Pre-defined consent templates for the dental clinic
export interface ConsentTemplate {
  id: string;
  name: string;
  type: string;
  description: string;
  content: string;
}

// Helper function to inject dynamic clinic info into template content
export function injectClinicInfo(content: string, clinicName: string): string {
  return content
    .replace(/Clínica Dental Diamond/g, clinicName)
    .replace(/Clinica Dental Diamond/g, clinicName);
}

export const CONSENT_TEMPLATES: ConsentTemplate[] = [
  {
    id: 'ortodoncia',
    name: 'Consentimiento Informado para Tratamiento de Ortodoncia',
    type: 'ortodoncia',
    description: 'Consentimiento informado especial para tratamientos de ortodoncia y ortopedia dentofacial',
    content: `CONSENTIMIENTO INFORMADO PARA TRATAMIENTO DE ORTODONCIA
{{CLINIC_NAME}}

Un tratamiento de ortodoncia exitoso es el resultado de una excelente relación entre el especialista y el paciente. En {{CLINIC_NAME}}, nos dedicamos a lograr su mejor sonrisa; sin embargo, como en toda disciplina médica, existen riesgos y limitaciones que usted debe conocer y aceptar antes de iniciar.

I. GENERALIDADES DEL TRATAMIENTO
Naturaleza de la Especialidad: La Ortodoncia y Ortopedia Dentofacial se encarga del diagnóstico, prevención y corrección de las maloclusiones y anomalías óseas. En nuestra clínica, este tratamiento es supervisado o ejecutado por especialistas con postgrado acreditado.
Resultados: Aunque planificamos para el éxito, no es posible garantizar satisfacción total ni prever todas las complicaciones. El éxito depende de su cooperación (citas, higiene y cuidado de aparatos).
Duración: El tiempo estimado puede extenderse por crecimiento imprevisto, falta de cooperación o problemas biológicos (periodontales). Extensiones significativas podrían generar honorarios adicionales.

II. RIESGOS Y LIMITACIONES COMUNES
Molestias: Durante el periodo de adaptación o ajustes, es normal sentir sensibilidad. Se pueden utilizar analgésicos comunes.
Descalcificación y Caries: La higiene deficiente con brackets aumenta drásticamente el riesgo de manchas blancas, caries y enfermedad periodontal. Son necesarias limpiezas regulares en {{CLINIC_NAME}}.
Resorción Radicular: Las raíces de algunos pacientes pueden acortarse durante el movimiento. Si se detecta una resorción significativa, el tratamiento podría pausarse o interrumpirse.
Recidiva (Movimiento Post-Tratamiento): Los dientes tienden a moverse toda la vida. El uso de retenedores es obligatorio por años para mantener los resultados. Sin ellos, los dientes se desplazarán.

III. COMPLICACIONES POTENCIALES
Daño Pulpar: Dientes con traumas previos o caries profundas pueden sufrir daño en el nervio al ser movidos, requiriendo endodoncia o, en casos graves, la pérdida del diente.
Articulación Temporomandibular (ATM): Pueden aparecer ruidos, dolor o dolores de cabeza. Cualquier síntoma debe informarse de inmediato al profesional tratante.
Lesiones por Aparatos: Brackets o alambres sueltos pueden causar llagas o ser ingeridos/inhalados. Informe cualquier daño en cuanto lo advierta.
Anclaje Temporal (Microtornillos): Si se requieren, existe riesgo de inflamación, aflojamiento o contacto con raíces nerviosas.

IV. RECONOCIMIENTO Y AUTORIZACIÓN
Consentimiento de Tratamiento: Reconozco que he leído y entendido este formulario. He tenido la oportunidad de hacer preguntas y comprendo las alternativas al tratamiento (incluyendo no realizarse nada). Doy mi consentimiento para el plan propuesto en {{CLINIC_NAME}}.
Registros Diagnósticos: Autorizo la toma de radiografías, fotografías y modelos antes, durante y después del tratamiento.
Uso de Información: Autorizo el uso de mis registros para fines de interconsulta profesional, educación o publicaciones científicas, resguardando mi identidad.
Honorarios: Entiendo que el costo de ortodoncia no incluye servicios de otros especialistas (cirugía, limpiezas, endodoncias o restauraciones).

Firma del Paciente / Padre o Tutor: ____________________________________________ 
(Nombre del Paciente: _______________________________________________________)
Fecha: ____________________

Firma del Profesional ({{CLINIC_NAME}}): ____________________________________`
  },
  {
    id: 'general',
    name: 'Consentimiento Informado General',
    type: 'otros',
    description: 'Consentimiento informado general para tratamientos odontológicos',
    content: `CONSENTIMIENTO INFORMADO GENERAL
{{CLINIC_NAME}}

Yo, {{PATIENT_NAME}} con el documento de identidad{{PATIENT_ID}} y que resido en el domicilio{{PATIENT_ADDRESS}} por medio del presente documento hago constar lo siguiente.

• Que he acudido a la clínica {{CLINIC_NAME}} donde he sido atendido por {{DOCTOR_NAME}}.

• Que se me ha explicado que debo participar en la elaboración de un diagnostico odontológico el cual incluirá un exámen clínico, un examen radiográfico de ser necesario y un expediente clínico con mi información personal. Asi mismo, me ha sido advertido y se me ha explicado claramente los riesgos de salud que ocurrirían al no cumplir con las recomendaciones que el odontólogo me proporcione, liberándolo de toda responsabilidad.

• Que entiendo que todos los tratamientos NO son gratuitos, ya que conllevan un costo el cual será comunicado previamente a realizar cualquier tratamiento y al llegar a un acuerdo se procederá luego de su cancelación.

• Autorizo a la clínica antes dicha a la toma de fotografías publicación con fines demostrativos y educativos para posteriormente publicar en redes sociales.`
  },
  {
    id: 'pediatrico',
    name: 'Consentimiento Informado para Tratamiento Odontopediátrico',
    type: 'pediatrico',
    description: 'Consentimiento informado para tratamientos odontológicos en pacientes menores de edad',
    content: `CONSENTIMIENTO INFORMADO PEDIATRICO

{{CURRENT_DATE}} 
Yo, {{REPRESENTANTE_LEGAL}} con DNI {{REP_NUMERO_IDENTIDAD}} y domicilio en {{PATIENT_ADDRESS}}, Padre/Madre/Tutor legal del paciente {{PATIENT_NAME}},
DECLARO: 
1. Que soy el representante legal del paciente menor de edad y otorgo consentimiento para la atención odontológica en {{CLINIC_NAME}}, bajo la responsabilidad del/la odontólogo/a {{DOCTOR_NAME}}. 
2. Que se me ha informado de manera clara y comprensible: 
a. La necesidad de realizar una historia clínica odontopediátrica completa, incluyendo examen intraoral, extraoral, radiográfico y de laboratorio si fuese necesario. o La naturaleza de las posibles enfermedades bucales detectadas, su evolución y las opciones de tratamiento disponibles.
b. Los beneficios esperados, riesgos y complicaciones potenciales de los procedimientos odontológicos (dolor, inflamación, dificultad para masticar, riesgo de infección, reacciones adversas a anestesia local, entre otros). 
3. Que entiendo que los tratamientos pueden requerir varias citas y que seguiré las indicaciones dadas por el profesional antes, durante y después de cada procedimiento, incluyendo las farmacológicas. 
4. Que se me ha explicado que los tratamientos tienen un costo previamente informado y que será cubierto antes de su realización. 
5. Que otorgo mi confianza al profesional tratante y autorizo la realización de los procedimientos necesarios para la atención odontopediátrica de mi representado.`
  }
];

export interface ConsentTemplate {
  id: string;
  name: string;
  type: string;
  description: string;
  content: string;
}

// Helper function to get template by ID
export function getConsentTemplate(templateId: string): ConsentTemplate | undefined {
  return CONSENT_TEMPLATES.find(template => template.id === templateId);
}

// Helper function to get templates by type
export function getConsentTemplatesByType(type: string): ConsentTemplate[] {
  return CONSENT_TEMPLATES.filter(template => template.type === type);
}

// Helper function to get all template types
export function getConsentTemplateTypes(): string[] {
  return [...new Set(CONSENT_TEMPLATES.map(template => template.type))];
}