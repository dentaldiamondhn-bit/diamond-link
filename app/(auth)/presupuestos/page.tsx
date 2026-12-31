'use client';
// Force dynamic rendering for this page

import { useState, useEffect, Suspense } from 'react';
import { useUser } from '@clerk/nextjs';
import { useRouter, useSearchParams } from 'next/navigation';
import { useHistoricalMode } from '@/contexts/HistoricalModeContext';
import { useRoleBasedAccess } from '@/hooks/useRoleBasedAccess';
import AccessDenied from '@/components/AccessDenied';
import { Patient } from '@/types/patient';
import { Quote, QuoteItem } from '@/types/quote';
import { Treatment } from '@/types/treatment';
import { Paquete } from '@/types/paquete';
import { Insumo } from '@/types/insumo';
import { Odontogram, DienteData } from '@/types/odontogram';
import { parseConteoPorEstado } from '@/services/presupuestoService';
import { getClinicLogoPng, getWhatsappIconPng, SvgPngResult, drawConteoBadges } from '@/services/pdfAssets';
import jsPDF from 'jspdf';
import { useActiveClinicLocation } from '@/hooks/useActiveClinicLocation';
import { getClinicName, getClinicAddress, formatClinicPhone } from '@/lib/clinicDisplay';
import { resolveDocumentClinicLocation } from '@/lib/documentClinic';
import AnimatedWhatsApp from '@/components/AnimatedWhatsApp';
import AnimatedRubish from '@/components/AnimatedRubish';

// Define Promotion interface
interface Promotion {
  id: number;
  codigo: string;
  nombre: string;
  descuento: number;
  precio_original: number;
  precio_promocional: number;
  moneda: string;
  notas?: string;
  fecha_inicio: string;
  fecha_fin: string;
  activo: boolean;
  veces_realizado: number;
  es_grupal?: boolean;
  tipo_promocion?: 'individual' | '2x1' | 'family' | 'friends';
  max_beneficiarios?: number;
}

export default function PresupuestosPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    }>
      <PresupuestosPageContent />
    </Suspense>
  );
}

function PresupuestosPageContent() {
  const { userRole, isLoaded } = useRoleBasedAccess();
  const { user } = useUser();
  const { location, locations } = useActiveClinicLocation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { bypassHistoricalMode, setBypassHistoricalMode, loadPatientSettings, savePatientSettings } = useHistoricalMode();

  if (!isLoaded) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
      </div>
    );
  }

  if (!userRole || (userRole !== 'admin' && userRole !== 'doctor' && userRole !== 'tech_support')) {
    return (
      <AccessDenied
        title="Acceso Denegado"
        message="No tienes permisos para acceder a los presupuestos."
        explanation="Esta área es exclusiva para administradores, doctores y personal de soporte técnico que pueden gestionar presupuestos."
        contactInfo="Si necesitas acceso, contacta a un administrador del sistema."
        onGoBack={() => window.history.back()}
      />
    );
  }
  
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [sharingQuote, setSharingQuote] = useState(false);
  const [currentPatient, setCurrentPatient] = useState<Patient | null>(null);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>('');
  const [treatmentSearch, setTreatmentSearch] = useState<string>('');
  const [odontogramPilot, setOdontogramPilot] = useState<Odontogram | null>(null);
  const [loadingOdontogramPilot, setLoadingOdontogramPilot] = useState(false);
  
  // Promotions state
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [paquetes, setPaquetes] = useState<Paquete[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [laboratorios, setLaboratorios] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'tratamientos' | 'promociones' | 'paquetes' | 'insumos' | 'laboratorios'>('tratamientos');

  // Load treatments from database
  const loadTreatments = async () => {
    try {
      const params = new URLSearchParams();
      if (selectedSpecialty) params.append('especialidad', selectedSpecialty);
      if (treatmentSearch) params.append('search', treatmentSearch);

      const response = await fetch(`/api/tratamientos/quotes?${params.toString()}`);
      if (response.ok) {
        const data = await response.json();
        setTreatments(data.treatments || []);
        setSpecialties(data.specialties || []);
      } else {
        // Failed to load treatments
      }
    } catch (error) {
      // Error loading treatments
    }
  };

  // Load treatments when filters change
  useEffect(() => {
    if (activeTab === 'tratamientos') {
      loadTreatments();
    }
  }, [selectedSpecialty, treatmentSearch, activeTab]);

  // Load promotions
  const loadPromotions = async () => {
    try {
      const response = await fetch('/api/promociones');
      if (response.ok) {
        const promotionsData = await response.json();
        setPromotions(promotionsData);
      }
    } catch (error) {
      setPromotions([]);
    };
  };

  // Load promotions when tab changes
  useEffect(() => {
    if (activeTab === 'promociones') {
      loadPromotions();
    }
  }, [activeTab]);

  // Load paquetes
  const loadPaquetes = async () => {
    try {
      const response = await fetch('/api/paquetes');
      if (response.ok) {
        const data = await response.json();
        setPaquetes(Array.isArray(data) ? data : []);
      }
    } catch {
      setPaquetes([]);
    };
  };

  // Load paquetes when tab changes
  useEffect(() => {
    if (activeTab === 'paquetes') {
      loadPaquetes();
    }
  }, [activeTab]);

  // Load insumos
  const loadInsumos = async () => {
    try {
      const response = await fetch('/api/insumos');
      if (response.ok) {
        const data = await response.json();
        setInsumos(Array.isArray(data) ? data : []);
      }
    } catch {
      setInsumos([]);
    };
  };

  // Load insumos when tab changes
  useEffect(() => {
    if (activeTab === 'insumos') {
      loadInsumos();
    }
  }, [activeTab]);

  // Load laboratorios
  const loadLaboratorios = async () => {
    try {
      const response = await fetch('/api/laboratorios');
      if (response.ok) {
        const data = await response.json();
        setLaboratorios(Array.isArray(data) ? data : []);
      }
    } catch {
      setLaboratorios([]);
    };
  };

  // Load laboratorios when tab changes
  useEffect(() => {
    if (activeTab === 'laboratorios') {
      loadLaboratorios();
    }
  }, [activeTab]);

  // Filter promotions based on search
  const filteredPromotions = promotions.filter(promotion =>
    promotion.nombre.toLowerCase().includes(treatmentSearch.toLowerCase()) ||
    promotion.codigo.toLowerCase().includes(treatmentSearch.toLowerCase())
  );

  // Filter paquetes based on search
  const filteredPaquetes = paquetes.filter(paquete =>
    paquete.nombre.toLowerCase().includes(treatmentSearch.toLowerCase()) ||
    paquete.codigo.toLowerCase().includes(treatmentSearch.toLowerCase())
  );

  // Filter insumos based on search
  const filteredInsumos = insumos.filter(insumo =>
    insumo.nombre.toLowerCase().includes(treatmentSearch.toLowerCase()) ||
    insumo.codigo.toLowerCase().includes(treatmentSearch.toLowerCase())
  );

  // Filter laboratorios based on search
  const filteredLaboratorios = laboratorios.filter(lab =>
    lab.nombre.toLowerCase().includes(treatmentSearch.toLowerCase()) ||
    lab.codigo?.toLowerCase().includes(treatmentSearch.toLowerCase())
  );

  // Add laboratorio to quote
  const addLaboratorioToQuote = (lab: any) => {
    const newItem: QuoteItem = {
      id: Date.now().toString(),
      description: `${lab.codigo} - ${lab.nombre} (LABORATORIO)`,
      quantity: 1,
      unit_price: lab.precio,
      total_price: lab.precio
    };
    addItemToQuote(newItem);
  };

  // Load odontogram-pilot data
  const loadOdontogramPilot = async (pacienteId: string) => {
    if (!pacienteId) return;
    
    setLoadingOdontogramPilot(true);
    try {
      const response = await fetch(`/api/odontogram-pilot/active?patient_id=${pacienteId}`, { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json();
        if (data.odontogram) {
          setOdontogramPilot(data.odontogram);
        }
      }
    } catch (error) {
      // Error loading odontogram-pilot
    } finally {
      setLoadingOdontogramPilot(false);
    }
  };

  // Format odontogram-pilot data for notes
  const formatOdontogramForNotes = (odontogramData: any): string => {
    const { datos_odontograma } = odontogramData;
    
    // Check if odontogram data exists
    if (!datos_odontograma || !datos_odontograma.dientes) {
      return '';
    }
    
    const teethWithIssues: string[] = [];
    const teethNotes: string[] = [];
    const statusCount: { [key: string]: number } = {};

    const adultToothNumbers = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28,
      48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
    const childToothNumbers = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65,
      85, 84, 83, 82, 81, 71, 72, 73, 74, 75];

    const teethToCount = datos_odontograma.tipo === 'nino' ? childToothNumbers : adultToothNumbers;

    // Collect all statuses (quadrants + central + individual faces) from a tooth
    const getToothStatuses = (diente: any): string[] => {
      if (!diente || typeof diente !== 'object') {
        return ['sano'];
      }

      const allStatuses: string[] = [];

      if (diente.estado && typeof diente.estado === 'string') {
        allStatuses.push(diente.estado);
      }

      if (diente.cuadrantes && typeof diente.cuadrantes === 'object') {
        const quadrantValues = Object.values(diente.cuadrantes).filter((v) => typeof v === 'string') as string[];
        allStatuses.push(...quadrantValues);
      }

      if (diente.central && typeof diente.central === 'string') {
        allStatuses.push(diente.central);
      }

      if (diente.caras && typeof diente.caras === 'object') {
        Object.values(diente.caras).forEach((face: any) => {
          if (face && typeof face === 'object' && face.estado && typeof face.estado === 'string') {
            allStatuses.push(face.estado);
          }
        });
      }

      if (allStatuses.length === 0) {
        return ['sano'];
      }

      return allStatuses;
    };

    const allTeeth = teethToCount;
    const statusPriority: { [key: string]: number } = { 'cariado': 1, 'obturado': 2, 'resina': 3, 'amalgama': 4, 'fracturado': 5, 'endodoncia_con_restauracion': 6, 'endodoncia_con_caries': 7, 'endodoncia_con_corona': 8, 'endodoncia_abierta': 9, 'endodoncia_con_provisional': 10, 'extraccionind': 11, 'corona': 12, 'implante': 13, 'protesis': 14, 'caries-restauracion': 15, 'sellante': 16, 'txpulpar': 16, 'ausente': 17, 'atricion': 18, 'erosion': 18, 'abfraccion': 19, 'abrasion': 19, 'erupcion': 20, 'apilado': 20, 'movilidad': 21, 'fistula': 22, 'odontopatia': 23, 'carilla': 24, 'carilla_resina': 25, 'carilla_defectuosa': 26, 'carilla_disilicato': 27, 'temporal': 28, 'raiz': 29, 'sano': 30 };
    allTeeth.forEach((toothNumber) => {
      const toothKey = toothNumber.toString();
      const diente = datos_odontograma.dientes[toothKey];
      const statuses = getToothStatuses(diente);

      const uniqueNonSano = new Set(statuses.filter(s => s !== 'sano'));
      if (uniqueNonSano.size === 0) {
        statusCount['sano'] = (statusCount['sano'] || 0) + 1;
      } else {
        uniqueNonSano.forEach(status => {
          statusCount[status] = (statusCount[status] || 0) + 1;
        });

        // Display the tooth once per unique status (if multiple quadrants share
        // the same status it is only shown once), sorted by prominence
        const observations = diente?.observaciones || diente?.nota;
        const tratamiento = diente?.tratamiento;

        Array.from(uniqueNonSano)
          .sort((a, b) => (statusPriority[b] || 99) - (statusPriority[a] || 99))
          .forEach(status => {
            let toothInfo = `Diente ${toothKey}: ${status}`;

            if (observations) {
              toothInfo += ` - ${observations}`;
            }

            if (tratamiento) {
              toothInfo += ` - Tratamiento: ${tratamiento}`;
            }

            teethWithIssues.push(toothInfo);
          });
      }

      const toothNote = diente?.observaciones || diente?.nota;
      if (toothNote && toothNote.trim()) {
        teethNotes.push(`Diente ${toothKey}: ${toothNote}`);
      }
    });
    
    let result = '=== DATOS DEL ODONTOGRAMA ===\n\n';
    
    // Section 1: Status Count (moved to top)
    if (Object.keys(statusCount).length > 0) {
      result += '=== CONTEO POR ESTADO ===\n';
      Object.entries(statusCount)
        .sort(([a], [b]) => (statusPriority[a] || 99) - (statusPriority[b] || 99))
        .forEach(([status, count]) => {
          result += `${status.charAt(0).toUpperCase() + status.slice(1)}: ${count} diente(s)\n`;
        });
      result += '\n';
    }
    
    // Section 2: Teeth with Issues
    if (teethWithIssues.length > 0) {
      result += '=== DIENTES CON PROBLEMAS ===\n';
      result += teethWithIssues.join('\n');
      result += '\n\n';
    }
    
    // Section 3: Individual Tooth Notes (from notes modal)
    if (teethNotes.length > 0) {
      result += '=== NOTAS INDIVIDUALES POR DIENTE ===\n';
      result += teethNotes.join('\n');
      result += '\n\n';
    }
    
    // Section 4: General Information
    if (datos_odontograma.informacion_general) {
      result += '=== INFORMACIÓN GENERAL ===\n';
      if (datos_odontograma.informacion_general.motivo_consulta) {
        result += `Motivo de consulta: ${datos_odontograma.informacion_general.motivo_consulta}\n`;
      }
      if (datos_odontograma.informacion_general.observaciones) {
        result += `Observaciones generales: ${datos_odontograma.informacion_general.observaciones}\n`;
      }
      result += '\n';
    }
    
    // Section 5: Planned Treatments
    if (datos_odontograma.tratamientos_planificados && datos_odontograma.tratamientos_planificados.length > 0) {
      result += '=== TRATAMIENTOS PLANIFICADOS ===\n';
      datos_odontograma.tratamientos_planificados.forEach((tratamiento, index) => {
        result += `${index + 1}. ${tratamiento.descripcion}\n`;
      });
    }
    
    // Section 6: Overall Odontogram Comments
    if (odontogramData.notas && odontogramData.notas.trim()) {
      if (result) result += '\n\n';
      result += '=== COMENTARIOS DEL ODONTOGRAMA ===\n';
      result += odontogramData.notas;
    }
    
    return result.trim();
  };

  // Auto-load odontogram data into notes when opening create form
  const autoLoadOdontogramData = () => {
    if (odontogramPilot && !newQuote.notes) {
      const formattedData = formatOdontogramForNotes(odontogramPilot);
      if (formattedData) {
        setNewQuote(prev => ({
          ...prev,
          notes: formattedData
        }));
      }
    }
  };

  // Example item shown as a hint when the quote has no items yet
  const createExampleItem = (): QuoteItem => ({
    id: 'example-item',
    description: 'Ejemplo: Profilaxis dental',
    quantity: 1,
    unit_price: 500,
    total_price: 500,
    isExample: true
  });

  // Form state for new quote
  const [newQuote, setNewQuote] = useState({
    treatment_description: '',
    notes: '',
    quote_date: '',
    items: [createExampleItem()]
  });

  useEffect(() => {
    if (showCreateForm && odontogramPilot && !newQuote.notes) {
      const formattedData = formatOdontogramForNotes(odontogramPilot);
      if (formattedData) {
        setNewQuote(prev => ({
          ...prev,
          notes: formattedData
        }));
      }
    }
  }, [showCreateForm, odontogramPilot, newQuote.notes]);

  // Get patient ID from URL
  const pacienteId = searchParams.get('id');

  useEffect(() => {
    // Wait until Clerk has finished loading auth state before making redirects.
    // If `isLoaded` is false we should not redirect, otherwise temporary unloaded
    // state during a full page reload causes an unwanted navigation to sign-in.
    if (!isLoaded) return;

    if (!user) {
      router.push('/sign-in');
      return;
    }

    if (!pacienteId) {
      alert('No se especificó el ID del paciente');
      router.push('/pacientes');
      return;
    }

    loadPatientData();
    loadQuotes();
    loadOdontogramPilot(pacienteId);
  }, [isLoaded, user, pacienteId]);

  const loadPatientData = async () => {
    try {
      const response = await fetch(`/api/patients/${pacienteId}`);
      if (response.ok) {
        const patient = await response.json();
        setCurrentPatient(patient);
      }
    } catch (error) {
      // Error loading patient data
    };
  };

  const loadQuotes = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/presupuestos?patient_id=${pacienteId}`, { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json();
        setQuotes(data.quotes || []);
      }
    } catch (error) {
      // Error loading quotes
    } finally {
      setLoading(false);
    }
  };

  const createQuote = async () => {
    if (!currentPatient) {
      alert('Por favor seleccione un paciente');
      return;
    }

    // Validate items
    const validItems = newQuote.items.filter(item => !item.isExample && item.description && item.unit_price > 0);
    if (validItems.length === 0) {
      alert('Por favor agregue al menos un ítem válido al presupuesto');
      return;
    }

    try {
      const total_amount = validItems.reduce((sum, item) => sum + item.total_price, 0);
      
      // Calculate expiration date from quote_date (or current date if no quote_date)
      const quoteDate = newQuote.quote_date ? new Date(newQuote.quote_date) : new Date();
      const expires_at = new Date(quoteDate.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();
      
      const requestBody = {
        patient_id: pacienteId,
        patient_name: currentPatient.nombre_completo,
        treatment_description: newQuote.treatment_description || null,
        notes: newQuote.notes,
        quote_date: newQuote.quote_date,
        items: validItems,
        total_amount,
        doctor_name: `${user.firstName} ${user.lastName}`,
        expires_at: expires_at,
      };
      
      const response = await fetch('/api/presupuestos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      if (response.ok) {
        setShowCreateForm(false);
        setNewQuote({
          treatment_description: '',
          notes: '',
          quote_date: '',
          items: [createExampleItem()]
        });
        await loadQuotes();
        alert('Presupuesto creado exitosamente');
      } else {
        const error = await response.json();
        console.error('API Error:', error);
        alert('Error al crear presupuesto: ' + error.error);
      }
    } catch (error) {
      alert('Error al crear presupuesto');
    };
  };

  const updateQuoteStatus = async (quoteId: string, status: Quote['status']) => {
    try {
      const response = await fetch('/api/presupuestos', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          quote_id: quoteId,
          status,
        }),
      });

      if (response.ok) {
        await loadQuotes();
        alert('Estado actualizado exitosamente');
      } else {
        const error = await response.json();
        alert('Error al actualizar estado: ' + error.error);
      }
    } catch (error) {
      alert('Error al actualizar estado');
    };
  };

  // Add an item to the quote, replacing the example item if it is still present
  const addItemToQuote = (newItem: QuoteItem) => {
    setNewQuote(prev => {
      const hasExample = prev.items.some(item => item.isExample);
      if (hasExample) {
        return { ...prev, items: [newItem] };
      }
      return { ...prev, items: [...prev.items, newItem] };
    });
  };

  // Add treatment to quote
  const addTreatmentToQuote = (treatment: Treatment) => {
    const newItem: QuoteItem = {
      id: Date.now().toString(),
      description: `${treatment.codigo} - ${treatment.nombre}`,
      quantity: 1,
      unit_price: treatment.precio,
      total_price: treatment.precio
    };

    addItemToQuote(newItem);
  };

  // Add promotion to quote
  const addPromotionToQuote = (promotion: Promotion) => {
    const newItem: QuoteItem = {
      id: Date.now().toString(),
      description: `${promotion.codigo} - ${promotion.nombre} (PROMOCIÓN ${promotion.descuento}% OFF)`,
      quantity: 1,
      unit_price: promotion.precio_promocional,
      total_price: promotion.precio_promocional
    };

    addItemToQuote(newItem);
  };

  // Add paquete to quote
  const addPaqueteToQuote = (paquete: Paquete) => {
    const newItem: QuoteItem = {
      id: Date.now().toString(),
      description: `${paquete.codigo} - ${paquete.nombre} (PAQUETE)`,
      quantity: 1,
      unit_price: paquete.precio_total,
      total_price: paquete.precio_total
    };

    addItemToQuote(newItem);
  };

  // Add insumo to quote
  const addInsumoToQuote = (insumo: Insumo) => {
    const newItem: QuoteItem = {
      id: Date.now().toString(),
      description: `${insumo.codigo} - ${insumo.nombre} (INSUMO)`,
      quantity: 1,
      unit_price: insumo.precio,
      total_price: insumo.precio
    };

    addItemToQuote(newItem);
  };

  const addItem = () => {
    addItemToQuote({ id: Date.now().toString(), description: '', quantity: 1, unit_price: 0, total_price: 0 });
  };

  const updateItem = (index: number, field: string, value: any) => {
    const updatedItems = [...newQuote.items];
    updatedItems[index] = { ...updatedItems[index], [field]: value };
    
    // Recalculate total price when quantity or unit price changes
    if (field === 'quantity' || field === 'unit_price') {
      updatedItems[index].total_price = updatedItems[index].quantity * updatedItems[index].unit_price;
    }
    
    setNewQuote(prev => ({ ...prev, items: updatedItems }));
  };

  const removeItem = (index: number) => {
    setNewQuote(prev => {
      const items = prev.items.filter((_, i) => i !== index);
      if (items.length === 0) {
        return { ...prev, items: [createExampleItem()] };
      }
      return { ...prev, items };
    });
  };

  const getStatusBadge = (status: Quote['status']) => {
    switch (status) {
      case 'pending':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      case 'accepted':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'rejected':
        return 'bg-red-100 text-red-800 border-red-200';
      case 'expired':
        return 'bg-gray-100 text-gray-800 border-gray-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const getStatusText = (status: Quote['status']) => {
    switch (status) {
      case 'pending': return 'Pendiente';
      case 'accepted': return 'Aceptado';
      case 'rejected': return 'Rechazado';
      case 'expired': return 'Expirado';
      default: return status;
    }
  };

  const isExpired = (expiresAt: string) => {
    if (!expiresAt) return false;
    
    let date: Date;
    
    // Handle different date formats
    if (expiresAt.includes('T') && expiresAt.includes('Z')) {
      date = new Date(expiresAt);
    } else if (expiresAt.includes('T')) {
      // Remove timezone offset and add Z to force UTC
      const dateWithoutOffset = expiresAt.split(/[+-]\d{2}:\d{2}$/)[0];
      date = new Date(dateWithoutOffset + 'Z');
    } else {
      date = new Date(expiresAt);
    }
    
    return date < new Date();
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'Fecha no disponible';
    
    let date: Date;
    
    // Handle different date formats
    if (dateString.includes('T') && dateString.includes('Z')) {
      // ISO format with Z: 2022-03-21T00:00:00.000Z
      date = new Date(dateString);
    } else if (dateString.includes('T')) {
      // ISO format with timezone offset: 2022-03-21T00:00:00+00:00
      // Remove timezone offset and add Z to force UTC
      const dateWithoutOffset = dateString.split(/[+-]\d{2}:\d{2}$/)[0];
      date = new Date(dateWithoutOffset + 'Z');
    } else {
      // Simple format: 2022-03-21
      date = new Date(dateString);
    }
    
    if (isNaN(date.getTime())) {
      console.error('Invalid date string:', dateString);
      return 'Fecha no disponible';
    }
    
    const day = date.getUTCDate(); // Use UTC methods
    const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const month = monthNames[date.getUTCMonth()];
    const year = date.getUTCFullYear();
    
    return `${day} de ${month} ${year}`;
  };

  // Get the display date for a quote (quote_date if available, otherwise created_at)
  const getQuoteDisplayDate = (quote: Quote) => {
    return quote.quote_date || quote.created_at;
  };
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  const formatNumber = (amount: number) => {
    return new Intl.NumberFormat('es-CO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  // Get currency for an item
  const getItemCurrency = (item: QuoteItem) => {
    const treatment = treatments.find(t => 
      item.description.includes(`${t.codigo} - ${t.nombre}`)
    );
    if (treatment) return treatment.moneda;
    const paquete = paquetes.find(p => 
      item.description.includes(`${p.codigo} - ${p.nombre}`)
    );
    if (paquete) return paquete.moneda;
    const insumo = insumos.find(i => 
      item.description.includes(`${i.codigo} - ${i.nombre}`)
    );
    if (insumo) return insumo.moneda;
    return 'HNL'; // Default to HNL for custom items
  };

  // Calculate total by currency
  const calculateTotalByCurrency = (currency: string) => {
    return newQuote.items
      .filter(item => !item.isExample)
      .filter(item => getItemCurrency(item) === currency)
      .reduce((sum, item) => sum + item.total_price, 0);
  };

  // Check if quote has USD items
  const hasUSDCurrency = () => {
    return newQuote.items.some(item => {
      if (item.isExample) return false;
      return getItemCurrency(item) === 'USD';
    });
  };

  // Analyze quote items to determine currencies
  const analyzeQuoteCurrencies = (quote: Quote) => {
    const hnlTotal = quote.items
      .filter(item => getItemCurrency(item) === 'HNL')
      .reduce((sum, item) => sum + item.total_price, 0);

    const usdTotal = quote.items
      .filter(item => getItemCurrency(item) === 'USD')
      .reduce((sum, item) => sum + item.total_price, 0);

    return { hnlTotal, usdTotal, hasUSD: usdTotal > 0 };
  };

  // Format quote amount display
  const formatQuoteAmount = (quote: Quote) => {
    const { hnlTotal, usdTotal, hasUSD } = analyzeQuoteCurrencies(quote);
    
    if (hasUSD && hnlTotal > 0) {
      return `L ${formatNumber(hnlTotal)} / $${formatNumber(usdTotal)}`;
    } else if (hasUSD) {
      return `$${formatNumber(usdTotal)}`;
    } else {
      return `L ${formatNumber(hnlTotal)}`;
    }
  };

  const generateQuotePdf = async (quote: Quote): Promise<jsPDF> => {
    // A saved quote keeps the clinic it was created under, regardless of the
    // active location selected in Configuración.
    const quoteClinic = resolveDocumentClinicLocation(quote.clinic_location_id, locations, location);
    const pdf = new jsPDF();
    const pageWidth = pdf.internal.pageSize.getWidth();
    const margin = 20;
    let y = 30;

    const ensureSpace = (needed: number) => {
      if (y + needed > 278) {
        pdf.addPage();
        y = 25;
      }
    };

    // Header
    let headerY = 30;
    try {
      const logoPng = await getClinicLogoPng(quoteClinic);
      const logoSize = 24;
      pdf.addImage(logoPng.dataUrl, 'PNG', pageWidth / 2 - logoSize / 2, 8, logoSize, logoSize);
      headerY = 44;
    } catch (error) {
      console.error('Error cargando el logo para el PDF:', error);
    }
    pdf.setFontSize(18);
    pdf.setFont('helvetica', 'bold');
    pdf.text(getClinicName(quoteClinic).toUpperCase(), pageWidth / 2, headerY, { align: 'center' });
    pdf.setFontSize(14);
    pdf.text('DETALLES DEL PRESUPUESTO', pageWidth / 2, headerY + 10, { align: 'center' });
    pdf.setDrawColor(10, 77, 74);
    pdf.setLineWidth(0.8);
    pdf.line(margin, headerY + 15, pageWidth - margin, headerY + 15);
    y = headerY + 25;

    const label = (text: string) => {
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(120);
      pdf.text(text, margin, y);
    };
    const value = (text: string) => {
      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(20);
      pdf.text(text, margin + 60, y);
    };
    const fieldRow = (l: string, v: string) => {
      ensureSpace(12);
      label(l);
      value(v);
      y += 12;
    };

    fieldRow('Paciente:', quote.patient_name || 'N/A');
    fieldRow('Doctor:', quote.doctor_name || 'N/A');
    fieldRow('Fecha:', formatDate(getQuoteDisplayDate(quote)));
    fieldRow('Expira:', formatDate(quote.expires_at));

    // Description
    ensureSpace(20);
    y += 4;
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(120);
    pdf.text('Descripcion del Tratamiento:', margin, y);
    y += 6;
    pdf.setFontSize(11);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(20);
    const descLines = pdf.splitTextToSize(quote.treatment_description || 'Sin descripcion', pageWidth - margin * 2);
    ensureSpace(descLines.length * 5 + 8);
    pdf.text(descLines, margin, y);
    y += descLines.length * 5 + 8;

    // Items
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(120);
    pdf.text('Items:', margin, y);
    y += 5;

    const items = (quote.items || []).filter((item: any) => !item.isExample);
    if (items.length === 0) {
      ensureSpace(10);
      pdf.setTextColor(150);
      pdf.text('Sin items registrados.', margin, y);
      y += 10;
    } else {
      // Column headers
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(90);
      pdf.text('Descripcion', margin + 4, y);
      pdf.text('P. Unit.', pageWidth - margin - 60, y, { align: 'right' });
      pdf.text('P. Total', pageWidth - margin - 20, y, { align: 'right' });
      y += 5;
      pdf.setDrawColor(220);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 7;

      items.forEach((item: any) => {
        const qty = item.quantity ? ` x${item.quantity}` : '';
        const currencyPrefix = getItemCurrency(item) === 'HNL' ? 'L ' : '$';
        const descLines = pdf.splitTextToSize(`${item.description}${qty}`, pageWidth - margin * 2 - 90);
        const unitPrice = `${currencyPrefix}${formatNumber(item.unit_price)}`;
        const totalPrice = `${currencyPrefix}${formatNumber(item.total_price)}`;
        ensureSpace(descLines.length * 5 + 4);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(30);
        pdf.text(descLines, margin + 4, y);
        pdf.setFont('helvetica', 'bold');
        pdf.text(unitPrice, pageWidth - margin - 60, y, { align: 'right' });
        pdf.text(totalPrice, pageWidth - margin - 20, y, { align: 'right' });
        y += descLines.length * 5 + 4;
      });

      // Totals
      const { hnlTotal, usdTotal, hasUSD } = analyzeQuoteCurrencies(quote);
      ensureSpace(20);
      y += 4;
      pdf.setDrawColor(200);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 7;
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(20);
      pdf.text('Total:', margin, y);
      pdf.text(`L ${formatNumber(hnlTotal)}`, pageWidth - margin - 20, y, { align: 'right' });
      y += 6;
      if (hasUSD) {
        pdf.text(`$${formatNumber(usdTotal)}`, pageWidth - margin - 20, y, { align: 'right' });
        y += 6;
      }
    }

    // Notas (conteo por estado badges)
    const conteoEntries = parseConteoPorEstado(quote.notes);
    if (conteoEntries.length > 0) {
      ensureSpace(20);
      y += 4;
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(120);
      pdf.text('Conteo por Estado:', margin, y);
      y += 7;
      y = drawConteoBadges(pdf, conteoEntries, margin, y, pageWidth - margin, ensureSpace);
    }

    // Notas
    if (quote.notes) {
      ensureSpace(20);
      y += 4;
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(120);
      pdf.text('Notas:', margin, y);
      y += 7;
      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(20);
      const notesLines = pdf.splitTextToSize(quote.notes, pageWidth - margin * 2);
      ensureSpace(notesLines.length * 5 + 8);
      pdf.text(notesLines, margin, y);
      y += notesLines.length * 5 + 8;
    }

    // Footer
    ensureSpace(16);
    let whatsappPng: SvgPngResult | null = null;
    try {
      whatsappPng = await getWhatsappIconPng();
    } catch (error) {
      console.error('Error cargando el icono de WhatsApp para el PDF:', error);
    }
    const clinicName = getClinicName(quoteClinic);
    const clinicPhone = formatClinicPhone(quoteClinic);
    const footerLegend = (pdf: jsPDF, y: number) => {
      const fontSize = 9;
      const boldPart = 'Sistema de Gestion Diamond Link';
      const midPart = ` - ${clinicName} - `;
      const phonePart = ` ${clinicPhone}`;
      const iconSize = 4.25;
      const gap = 1;
      pdf.setFontSize(fontSize);
      pdf.setFont('helvetica', 'bold');
      const boldW = pdf.getTextWidth(boldPart);
      pdf.setFont('helvetica', 'normal');
      const midW = pdf.getTextWidth(midPart);
      const phoneW = pdf.getTextWidth(phonePart);
      const iconW = whatsappPng ? iconSize + gap : 0;
      const totalW = boldW + midW + phoneW + iconW + gap;
      let x = (pageWidth - totalW) / 2;
      pdf.setFont('helvetica', 'bold');
      pdf.text(boldPart, x, y);
      x += boldW;
      pdf.setFont('helvetica', 'normal');
      pdf.text(midPart, x, y);
      x += midW + gap;
      if (whatsappPng) {
        const iconH = (whatsappPng.height / whatsappPng.width) * iconSize;
        pdf.addImage(whatsappPng.dataUrl, 'PNG', x, y - iconH + 1.5, iconSize, iconH);
        x += iconSize + gap;
      }
      pdf.text(phonePart, x, y);
    };
    const clinicAddress = getClinicAddress(quoteClinic);
    const totalPages = pdf.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'italic');
      pdf.setTextColor(150);
      pdf.text(`Generado el: ${new Date().toLocaleString('es-ES')}`, pageWidth / 2, 284, { align: 'center' });
      pdf.setTextColor(140);
      footerLegend(pdf, 288);
      pdf.setFont('helvetica', 'normal');
      pdf.text(
        clinicAddress,
        pageWidth / 2,
        292,
        { align: 'center' }
      );
    }

    return pdf;
  };

  const handleShareQuote = async (quote: Quote) => {
    if (!quote) return;
    setSharingQuote(true);
    try {
      const pdf = await generateQuotePdf(quote);
      const filename = `presupuesto_${(quote.patient_name || 'paciente').replace(/\s+/g, '_')}.pdf`;
      const pdfBlob = pdf.output('blob');

      const { hnlTotal, usdTotal, hasUSD } = analyzeQuoteCurrencies(quote);
      const totals = hasUSD && hnlTotal > 0
        ? `L ${formatNumber(hnlTotal)} / $${formatNumber(usdTotal)}`
        : hasUSD ? `$${formatNumber(usdTotal)}` : `L ${formatNumber(hnlTotal)}`;

      const shareClinic = resolveDocumentClinicLocation(quote.clinic_location_id, locations, location);
      const clinicName = getClinicName(shareClinic);
      const message = `Hola ${(quote.patient_name || '').split(' ')[0]}, le comparto su presupuesto de la ${clinicName}:\n\nFecha: ${formatDate(getQuoteDisplayDate(quote))}\n${quote.treatment_description ? `Tratamiento: ${quote.treatment_description}\n` : ''}Total: ${totals}\nEstado: ${getStatusText(quote.status)}\n\nQuedamos a su disposicion.`;

      const file = new File([pdfBlob], filename, { type: 'application/pdf' });
      const nav = navigator as any;

      // Share the PDF file attached to WhatsApp via Web Share API
      // Note: this opens the system share sheet where you pick WhatsApp —
      // on web, attaching a file to WhatsApp is only possible via navigator.share.
      if (nav.share && nav.canShare && nav.canShare({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: `Presupuesto - ${clinicName}`, text: message });
        } catch (shareError: any) {
          if (shareError?.name === 'AbortError') return;
          console.error('Error al compartir:', shareError);
          alert('No se pudo compartir el presupuesto.');
        }
      } else {
        alert('No se puede compartir directamente desde este dispositivo.');
      }
    } catch (error) {
      console.error('Error sharing quote:', error);
      alert('No se pudo generar el PDF del presupuesto');
    } finally {
      setSharingQuote(false);
    }
  };

  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
      </div>
    );
  }

  return (
    <div data-rr-block className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div>
              <div className="space-y-1">
                <p className="text-gray-600 dark:text-gray-400">
                  {currentPatient ? `Presupuestos para ${currentPatient.nombre_completo}` : 'Cargando...'}
                </p>
                {currentPatient && (
                  <div className="flex flex-wrap items-center gap-4 text-sm text-gray-500 dark:text-gray-400">
                    {/* HN ID Number */}
                    <div className="flex items-center">
                      <i className="fas fa-id-card mr-2 text-gray-400"></i>
                      <span>{currentPatient.tipo_identificacion}: {currentPatient.numero_identidad}</span>
                    </div>
                    
                    {/* Phone with Country Code and WhatsApp Link */}
                    {currentPatient.telefono && (
                      <div className="flex items-center">
                        <a
                          href={`https://wa.me/${currentPatient.codigopais && currentPatient.codigopais !== '+504' 
                            ? `${currentPatient.codigopais.replace('+', '')}${currentPatient.telefono}`
                            : `504${currentPatient.telefono}`
                          }`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 transition-colors"
                          title="Enviar mensaje por WhatsApp"
                        >
                          <div className="w-5 h-5 mr-2 flex items-center justify-center">
                            <AnimatedWhatsApp />
                          </div>
                          <span>
                            {currentPatient.codigopais && currentPatient.codigopais !== '+504' 
                              ? `${currentPatient.codigopais} ${currentPatient.telefono}`
                              : `+504 ${currentPatient.telefono}`
                            }
                          </span>
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => router.push(`/menu-navegacion?id=${pacienteId}`)}
                className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors flex items-center"
              >
                <i className="fas fa-arrow-left mr-2"></i>
                Volver
              </button>
              <button
                onClick={() => {
                  setShowCreateForm(true);
                  autoLoadOdontogramData();
                }}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg transition-colors flex items-center"
              >
                <i className="fas fa-plus mr-2"></i>
                Nuevo Presupuesto
              </button>
            </div>
          </div>
        </div>

        {/* Create Quote Form */}
        {showCreateForm && (
          <div className="bg-white dark:bg-gray-800 rounded-lg p-6 mb-6">
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
              <i className="fas fa-file-invoice mr-2 text-teal-600"></i>
              Crear Nuevo Presupuesto
            </h2>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Descripción del Tratamiento
                </label>
                <textarea
                  value={newQuote.treatment_description}
                  onChange={(e) => setNewQuote(prev => ({ ...prev, treatment_description: e.target.value }))}
                  className="block w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg leading-5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                  rows={3}
                  placeholder="Describa el tratamiento a realizar..."
                />
              </div>
              
              {/* Date Picker */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Fecha del Presupuesto *
                </label>
                <input
                  type="date"
                  value={newQuote.quote_date}
                  onChange={(e) => setNewQuote(prev => ({ ...prev, quote_date: e.target.value }))}
                  className="block w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                />
              </div>

              {/* Treatment Selector */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Agregar Tratamientos de la Base de Datos
                </label>
                
                {/* Tabs */}
                <div className="flex flex-wrap space-x-1 mb-3 bg-gray-100 dark:bg-gray-700 rounded-lg p-1">
                  <button
                    onClick={() => setActiveTab('tratamientos')}
                    className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                      activeTab === 'tratamientos'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    Tratamientos
                  </button>
                  <button
                    onClick={() => setActiveTab('promociones')}
                    className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                      activeTab === 'promociones'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    Promociones
                  </button>
                  <button
                    onClick={() => setActiveTab('paquetes')}
                    className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                      activeTab === 'paquetes'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    Paquetes
                  </button>
                  <button
                    onClick={() => setActiveTab('insumos')}
                    className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                      activeTab === 'insumos'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    Insumos
                  </button>
                  <button
                    onClick={() => setActiveTab('laboratorios')}
                    className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                      activeTab === 'laboratorios'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    Laboratorios
                  </button>
                </div>
                
                {/* Treatments Tab */}
                {activeTab === 'tratamientos' && (
                  <div>
                    {/* Filters */}
                    <div className="flex flex-col sm:flex-row gap-2 mb-3">
                      <select
                        value={selectedSpecialty}
                        onChange={(e) => setSelectedSpecialty(e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                      >
                        <option value="">Todas las Especialidades</option>
                        {specialties.map(specialty => (
                          <option key={specialty} value={specialty}>{specialty}</option>
                        ))}
                      </select>
                      
                      <input
                        type="text"
                        value={treatmentSearch}
                        onChange={(e) => setTreatmentSearch(e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                        placeholder="Buscar tratamiento..."
                      />
                    </div>

                    {/* Treatments List */}
                    <div className="max-h-40 overflow-y-auto border border-gray-200 dark:border-gray-600 rounded-lg">
                      {treatments.length > 0 ? (
                        treatments.map(treatment => (
                          <div
                            key={treatment.id}
                            onClick={() => addTreatmentToQuote(treatment)}
                            className="flex items-center justify-between p-2 hover:bg-gray-100 dark:hover:bg-gray-600 cursor-pointer border-b border-gray-100 dark:border-gray-700 last:border-b-0"
                          >
                            <div className="flex-1">
                              <div className="font-medium text-sm text-gray-900 dark:text-white">
                                {treatment.codigo} - {treatment.nombre}
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">
                                {treatment.especialidad}
                              </div>
                            </div>
                            <div className="text-sm font-medium text-teal-600 dark:text-teal-400">
                              {treatment.moneda === 'HNL' ? 'L ' : '$'}{formatNumber(treatment.precio)}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-4 text-center text-gray-500 dark:text-gray-400 text-sm">
                          No se encontraron tratamientos
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Promociones Tab */}
                {activeTab === 'promociones' && (
                  <div>
                    {/* Filters */}
                    <div className="flex flex-col sm:flex-row gap-2 mb-3">
                      <input
                        type="text"
                        value={treatmentSearch}
                        onChange={(e) => setTreatmentSearch(e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                        placeholder="Buscar promoción..."
                      />
                    </div>

                    {/* Promotions List */}
                    <div className="max-h-40 overflow-y-auto border border-gray-200 dark:border-gray-600 rounded-lg">
                      {filteredPromotions.length > 0 ? (
                        filteredPromotions.map(promotion => (
                          <div
                            key={promotion.id}
                            onClick={() => addPromotionToQuote(promotion)}
                            className="flex items-center justify-between p-2 hover:bg-gray-100 dark:hover:bg-gray-600 cursor-pointer border-b border-gray-100 dark:border-gray-700 last:border-b-0"
                          >
                            <div className="flex-1">
                              <div className="font-medium text-sm text-gray-900 dark:text-white">
                                {promotion.codigo} - {promotion.nombre}
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">
                                {promotion.descuento}% OFF - Vigente hasta: {new Date(promotion.fecha_fin).toLocaleDateString()}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-xs text-gray-500 dark:text-gray-400 line-through">
                                {promotion.moneda === 'HNL' ? 'L ' : '$'}{formatNumber(promotion.precio_original)}
                              </div>
                              <div className="text-sm font-medium text-green-600 dark:text-green-400">
                                {promotion.moneda === 'HNL' ? 'L ' : '$'}{formatNumber(promotion.precio_promocional)}
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-4 text-center text-gray-500 dark:text-gray-400 text-sm">
                          No se encontraron promociones
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Paquetes Tab */}
                {activeTab === 'paquetes' && (
                  <div>
                    {/* Filters */}
                    <div className="flex flex-col sm:flex-row gap-2 mb-3">
                      <input
                        type="text"
                        value={treatmentSearch}
                        onChange={(e) => setTreatmentSearch(e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                        placeholder="Buscar paquete..."
                      />
                    </div>

                    {/* Paquetes List */}
                    <div className="max-h-40 overflow-y-auto border border-gray-200 dark:border-gray-600 rounded-lg">
                      {filteredPaquetes.length > 0 ? (
                        filteredPaquetes.map(paquete => (
                          <div
                            key={paquete.id}
                            onClick={() => addPaqueteToQuote(paquete)}
                            className="flex items-center justify-between p-2 hover:bg-gray-100 dark:hover:bg-gray-600 cursor-pointer border-b border-gray-100 dark:border-gray-700 last:border-b-0"
                          >
                            <div className="flex-1">
                              <div className="font-medium text-sm text-gray-900 dark:text-white">
                                {paquete.codigo} - {paquete.nombre}
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">
                                {paquete.descripcion || `Paquete de ${paquete.max_pacientes || 1} paciente(s)`}
                              </div>
                            </div>
                            <div className="text-sm font-medium text-teal-600 dark:text-teal-400">
                              {paquete.moneda === 'HNL' ? 'L ' : '$'}{formatNumber(paquete.precio_total)}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-4 text-center text-gray-500 dark:text-gray-400 text-sm">
                          No se encontraron paquetes
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Insumos Tab */}
                {activeTab === 'insumos' && (
                  <div>
                    {/* Filters */}
                    <div className="flex flex-col sm:flex-row gap-2 mb-3">
                      <input
                        type="text"
                        value={treatmentSearch}
                        onChange={(e) => setTreatmentSearch(e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                        placeholder="Buscar insumo..."
                      />
                    </div>

                    {/* Insumos List */}
                    <div className="max-h-40 overflow-y-auto border border-gray-200 dark:border-gray-600 rounded-lg">
                      {filteredInsumos.length > 0 ? (
                        filteredInsumos.map(insumo => (
                          <div
                            key={insumo.id}
                            onClick={() => addInsumoToQuote(insumo)}
                            className="flex items-center justify-between p-2 hover:bg-gray-100 dark:hover:bg-gray-600 cursor-pointer border-b border-gray-100 dark:border-gray-700 last:border-b-0"
                          >
                            <div className="flex-1">
                              <div className="font-medium text-sm text-gray-900 dark:text-white">
                                {insumo.codigo} - {insumo.nombre}
                              </div>
                              {insumo.descripcion && (
                                <div className="text-xs text-gray-500 dark:text-gray-400">
                                  {insumo.descripcion}
                                </div>
                              )}
                            </div>
                            <div className="text-sm font-medium text-teal-600 dark:text-teal-400">
                              {insumo.moneda === 'HNL' ? 'L ' : '$'}{formatNumber(insumo.precio)}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-4 text-center text-gray-500 dark:text-gray-400 text-sm">
                          No se encontraron insumos
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Laboratorios Tab */}
                {activeTab === 'laboratorios' && (
                  <div>
                    {/* Filters */}
                    <div className="flex flex-col sm:flex-row gap-2 mb-3">
                      <input
                        type="text"
                        value={treatmentSearch}
                        onChange={(e) => setTreatmentSearch(e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                        placeholder="Buscar laboratorio..."
                      />
                    </div>

                    {/* Laboratorios List */}
                    <div className="max-h-40 overflow-y-auto border border-gray-200 dark:border-gray-600 rounded-lg">
                      {filteredLaboratorios.length > 0 ? (
                        filteredLaboratorios.map(lab => (
                          <div
                            key={lab.id}
                            onClick={() => addLaboratorioToQuote(lab)}
                            className="flex items-center justify-between p-2 hover:bg-gray-100 dark:hover:bg-gray-600 cursor-pointer border-b border-gray-100 dark:border-gray-700 last:border-b-0"
                          >
                            <div className="flex-1">
                              <div className="font-medium text-sm text-gray-900 dark:text-white">
                                {lab.codigo} - {lab.nombre}
                              </div>
                              {lab.laboratorio_nombre && (
                                <div className="text-xs text-gray-500 dark:text-gray-400">
                                  Lab: {lab.laboratorio_nombre}
                                </div>
                              )}
                            </div>
                            <div className="text-sm font-medium text-teal-600 dark:text-teal-400">
                              {lab.moneda === 'HNL' ? 'L ' : '$'}{formatNumber(lab.precio)}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-4 text-center text-gray-500 dark:text-gray-400 text-sm">
                          No se encontraron trabajos de laboratorio
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Ítems del Presupuesto
                </label>
                <div className="space-y-2">
                  {newQuote.items.map((item, index) => item.isExample ? (
                    <div key={item.id} className="flex items-center space-x-2 p-3 bg-gray-50 dark:bg-gray-700 rounded-lg">
                      <div className="flex-1 px-3 py-2 bg-white dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-400 dark:text-gray-500">
                        {item.description}
                      </div>
                      <div className="w-20 px-3 py-2 bg-white dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-400 dark:text-gray-500 text-center">
                        {item.quantity}
                      </div>
                      <div className="w-32 px-3 py-2 bg-white dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-400 dark:text-gray-500">
                        {getItemCurrency(item) === 'HNL' ? 'L ' : '$'}{formatNumber(item.unit_price)}
                      </div>
                      <div className="w-32 px-3 py-2 bg-gray-100 dark:bg-gray-600 rounded-lg text-sm font-medium">
                        {getItemCurrency(item) === 'HNL' ? 'L ' : '$'}{formatNumber(item.total_price)}
                      </div>
                      <span className="text-xs text-gray-400 dark:text-gray-500 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-full px-2 py-1">
                        Ejemplo
                      </span>
                    </div>
                  ) : (
                    <div key={item.id} className="flex items-center space-x-2 p-3 bg-gray-50 dark:bg-gray-700 rounded-lg">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) => updateItem(index, 'description', e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm"
                        placeholder="Descripción del ítem"
                      />
                      <input
                        type="number"
                        value={item.quantity}
                        onChange={(e) => updateItem(index, 'quantity', parseInt(e.target.value) || 0)}
                        className="w-20 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm"
                        placeholder="Cant"
                        min="1"
                      />
                      <input
                        type="number"
                        value={item.unit_price}
                        onChange={(e) => updateItem(index, 'unit_price', parseFloat(e.target.value) || 0)}
                        className="w-32 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm"
                        placeholder="Precio unit"
                        min="0"
                        step="0.01"
                      />
                      <div className="w-32 px-3 py-2 bg-gray-100 dark:bg-gray-600 rounded-lg text-sm font-medium">
                        {getItemCurrency(item) === 'HNL' ? 'L ' : '$'}{formatNumber(item.total_price)}
                      </div>
                      <button
                        onClick={() => removeItem(index)}
                        disabled={newQuote.items.length === 1}
                        className="p-2 text-red-600 hover:text-red-800 disabled:opacity-50"
                      >
                        <div className="w-4 h-4 flex items-center justify-center">
                          <AnimatedRubish />
                        </div>
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  onClick={addItem}
                  className="mt-2 px-3 py-1 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
                >
                  <i className="fas fa-plus mr-1"></i>
                  Agregar Ítem
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Notas (Opcional)
                  {newQuote.notes && newQuote.notes.includes('=== DATOS DEL ODONTOGRAMA ===') && (
                    <span className="ml-2 text-xs bg-green-100 text-green-800 px-2 py-1 rounded-full">
                      <i className="fas fa-check-circle mr-1"></i>
                      Datos del odontograma cargados
                    </span>
                  )}
                </label>
                <textarea
                  value={newQuote.notes}
                  onChange={(e) => setNewQuote(prev => ({ ...prev, notes: e.target.value }))}
                  className="block w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg leading-5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                  rows={4}
                  placeholder="Notas adicionales..."
                />
                {loadingOdontogramPilot && (
                  <div className="mt-2 text-xs text-gray-500 dark:text-gray-400 flex items-center">
                    <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-teal-600 mr-2"></div>
                    Cargando datos del odontograma pilot...
                  </div>
                )}
              </div>

              {/* Totals Section */}
              <div className="flex items-center justify-between p-4 bg-gray-100 dark:bg-gray-700 rounded-lg">
                <div className="flex-1">
                  {/* HNL Total */}
                  <div className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                    Total HNL: L {formatNumber(calculateTotalByCurrency('HNL'))}
                  </div>
                  
                  {/* USD Total - Only show if there are USD items */}
                  {hasUSDCurrency() && (
                    <div className="text-lg font-semibold text-gray-900 dark:text-white">
                      Total USD: ${formatNumber(calculateTotalByCurrency('USD'))}
                    </div>
                  )}
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  Válido por 6 meses
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-3 mt-6">
              <button
                onClick={() => {
                  setShowCreateForm(false);
                  setNewQuote({
                    treatment_description: '',
                    notes: '',
                    quote_date: '',
                    items: [createExampleItem()]
                  });
                }}
                className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={createQuote}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg transition-colors"
              >
                <i className="fas fa-save mr-2"></i>
                Crear Presupuesto
              </button>
            </div>
          </div>
        )}

        {/* Quotes List */}
        <div className="bg-white dark:bg-gray-800 rounded-lg">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
            </div>
          ) : quotes.length === 0 ? (
            <div className="text-center py-12">
              <i className="fas fa-file-invoice text-gray-400 text-5xl mb-4"></i>
              <p className="text-gray-500 dark:text-gray-400">
                No hay presupuestos para este paciente
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Fecha
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Tratamiento
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Monto
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Expira
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Estado
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
                  {quotes.map((quote) => (
                    <tr key={quote.id} className="hover:bg-gray-50 dark:hover:bg-gray-700">
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                        {formatDate(getQuoteDisplayDate(quote))}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-900 dark:text-white">
                        <div className="max-w-xs truncate" title={quote.treatment_description}>
                          {quote.treatment_description}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-white">
                        {formatQuoteAmount(quote)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                        <span className={isExpired(quote.expires_at) ? 'text-red-600 font-medium' : ''}>
                          {formatDate(quote.expires_at)}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-2 py-1 text-xs font-medium rounded-full border ${getStatusBadge(quote.status)}`}>
                          {getStatusText(quote.status)}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => {
                              setSelectedQuote(quote);
                              setShowDetailsModal(true);
                            }}
                            className="p-1 text-blue-600 hover:text-blue-800"
                            title="Ver detalles"
                          >
                            <i className="fas fa-eye"></i>
                          </button>
                          {quote.status === 'pending' && !isExpired(quote.expires_at) && (
                            <>
                              <button
                                onClick={() => updateQuoteStatus(quote.id, 'accepted')}
                                className="p-1 text-green-600 hover:text-green-800"
                                title="Aceptar"
                              >
                                <i className="fas fa-check"></i>
                              </button>
                              <button
                                onClick={() => updateQuoteStatus(quote.id, 'rejected')}
                                className="p-1 text-red-600 hover:text-red-800"
                                title="Rechazar"
                              >
                                <i className="fas fa-times"></i>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Quote Details Modal */}
        {showDetailsModal && selectedQuote && (
          <div className="fixed inset-0 z-50 overflow-y-auto">
            <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
              <div className="fixed inset-0 transition-opacity" aria-hidden="true">
                <div className="absolute inset-0 bg-gray-500 opacity-75"></div>
              </div>
              <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>
              <div className="inline-block align-bottom bg-white rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-4xl sm:w-full">
                <div className="bg-white px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                  <div className="sm:flex sm:items-start">
                    <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left w-full">
                      <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">
                        Detalles del Presupuesto
                      </h3>
                      
                      <div className="grid grid-cols-2 gap-4 mb-4">
                        <div>
                          <p className="text-sm text-gray-500">Paciente:</p>
                          <p className="font-medium">{selectedQuote.patient_name}</p>
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">Doctor:</p>
                          <p className="font-medium">{selectedQuote.doctor_name}</p>
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">Fecha:</p>
                          <p className="font-medium">{formatDate(getQuoteDisplayDate(selectedQuote))}</p>
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">Expira:</p>
                          <p className={`font-medium ${isExpired(selectedQuote.expires_at) ? 'text-red-600' : ''}`}>
                            {formatDate(selectedQuote.expires_at)}
                          </p>
                        </div>
                      </div>

                      <div className="mb-4">
                        <p className="text-sm text-gray-500 mb-2">Descripción del Tratamiento:</p>
                        <p className="text-gray-900">{selectedQuote.treatment_description}</p>
                      </div>

                      <div className="mb-4">
                        <p className="text-sm text-gray-500 mb-2">Ítems:</p>
                        <div className="bg-gray-50 rounded-lg p-4">
                          {selectedQuote.items.map((item, index) => (
                            <div key={item.id} className="flex justify-between items-center py-2 border-b border-gray-200 last:border-0">
                              <div className="flex-1">
                                <span className="font-medium">{item.description}</span>
                                <span className="text-sm text-gray-500 ml-2">x{item.quantity}</span>
                              </div>
                              <div className="text-right">
                                <div className="font-medium">
                                  {getItemCurrency(item) === 'HNL' ? 'L ' : '$'}{formatNumber(item.unit_price)}
                                </div>
                                <div className="text-sm text-gray-500">
                                  {getItemCurrency(item) === 'HNL' ? 'L ' : '$'}{formatNumber(item.total_price)}
                                </div>
                              </div>
                            </div>
                          ))}
                          <div className="flex justify-between items-center pt-4 mt-4 border-t-2 border-gray-300">
                            <div>
                              <span className="text-lg font-bold">Total:</span>
                            </div>
                            <div className="text-right">
                              {(() => {
                                const { hnlTotal, usdTotal, hasUSD } = analyzeQuoteCurrencies(selectedQuote);
                                return (
                                  <>
                                    <div className="text-lg font-bold">L {formatNumber(hnlTotal)}</div>
                                    {hasUSD && <div className="text-lg font-bold">${formatNumber(usdTotal)}</div>}
                                  </>
                                );
                              })()}
                            </div>
                          </div>
                        </div>
                      </div>

                      {selectedQuote.notes && (
                        <div className="mb-4">
                          <p className="text-sm text-gray-500 mb-2">Notas:</p>
                          <p className="text-gray-900">{selectedQuote.notes}</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="bg-gray-50 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse">
                  <button
                    type="button"
                    onClick={() => handleShareQuote(selectedQuote)}
                    disabled={sharingQuote}
                    className="w-full inline-flex justify-center items-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-green-600 text-base font-medium text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 sm:ml-3 sm:w-auto sm:text-sm disabled:opacity-50"
                  >
                    <i className={`fab fa-whatsapp mr-2 ${sharingQuote ? 'animate-pulse' : ''}`}></i>
                    {sharingQuote ? 'Generando PDF...' : 'Compartir'}
                  </button>
                  <button
                    type="button"
                    className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-teal-600 text-base font-medium text-white hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-500 sm:ml-3 sm:w-auto sm:text-sm"
                    onClick={() => setShowDetailsModal(false)}
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
  );
}
