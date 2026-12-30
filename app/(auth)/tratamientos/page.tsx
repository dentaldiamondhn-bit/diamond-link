'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { Treatment, Promotion } from '../../../types/treatment';
import { Paquete } from '../../../types/paquete';
import { formatCurrency, getCurrencySymbol, getAvailableCurrencies, type Currency } from '../../../utils/currencyUtils';
import { formatPhoneDisplay, createWhatsAppUrl } from '../../../utils/phoneUtils';
import { formatDateForDisplay } from '../../../utils/dateUtils';
import { getPatientType, calculateAge } from '../../../utils/patientTypeUtils';
import { getRecordCategoryInfo, getRecordCategoryInfoSync } from '../../../utils/recordCategoryUtils';
import AnimatedRubish from '@/components/AnimatedRubish';
import AnimatedWhatsApp from '@/components/AnimatedWhatsApp';
import { CompletedTreatmentService } from '@/services/completedTreatmentService';
import type { CompletedTreatment, TreatmentItem } from '../../../services/completedTreatmentService';
import { TreatmentService } from '../../../services/treatmentService';
import LoadingAnimation from '../../../components/LoadingAnimation';
import { usePagePreferences } from '../../../hooks/useUserPreferences';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/contexts/ThemeContext';
import { useRoleBasedAccess } from '@/hooks/useRoleBasedAccess';
import AccessDenied from '@/components/AccessDenied';
import { resolveTreatmentDefaultSplit } from '../../../src/lib/feeSplitDefaults';
import CurrencyAmountInput from '../../../components/ui/CurrencyAmountInput';
import { Microscope } from 'lucide-react';

function formatDefaultSplitBadge(treatment: Treatment): string | null {
  const value = Number(treatment.default_specialist_split_value ?? 0);
  if (!treatment.default_specialist_split_mode || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return treatment.default_specialist_split_mode === 'percentage'
    ? `Especialista: ${value}%`
    : `Especialista: ${formatCurrency(value, treatment.moneda)}`;
}

export default function TratamientosPage() {
  const { userRole, isLoaded } = useRoleBasedAccess();
  const { user } = useUser();
  const { resolvedTheme } = useTheme();
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [paquetes, setPaquetes] = useState<Paquete[]>([]);
  const [insumos, setInsumos] = useState<any[]>([]);
  const [laboratorios, setLaboratorios] = useState<any[]>([]);
  const [laboratoriosOrders, setLaboratoriosOrders] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'tratamientos' | 'promociones' | 'paquetes' | 'insumos' | 'laboratorios'>('tratamientos');
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedTreatment, setSelectedTreatment] = useState<Treatment | null>(null);
  const [selectedPromotion, setSelectedPromotion] = useState<Promotion | null>(null);
  const [selectedPaquete, setSelectedPaquete] = useState<Paquete | null>(null);
  const [selectedInsumo, setSelectedInsumo] = useState<any | null>(null);
  const [selectedLaboratorio, setSelectedLaboratorio] = useState<any | null>(null);
const [selectedLaboratorioType, setSelectedLaboratorioType] = useState<'catalogo' | 'orden'>('catalogo');
  const [selectedTreatments, setSelectedTreatments] = useState<TreatmentItem[]>([]);
  
  // Form data states
  const [treatmentFormData, setTreatmentFormData] = useState<Treatment>({
    codigo: '',
    nombre: '',
    especialidad: '',
    precio: 0,
    moneda: 'HNL',
    notas: '',
    veces_realizado: 0,
    activo: true,
    default_specialist_split_mode: null,
    default_specialist_split_value: null,
    doctor_id: null
  });
  const [promotionFormData, setPromotionFormData] = useState<Promotion>({
    codigo: '',
    nombre: '',
    descuento: 0,
    precio_original: 0,
    precio_promocional: 0,
    moneda: 'HNL',
    fecha_inicio: '',
    fecha_fin: '',
    activo: true,
    veces_realizado: 0,
  });
  const [paqueteFormData, setPaqueteFormData] = useState<Paquete>({
    codigo: '',
    nombre: '',
    descripcion: '',
    precio_total: 0,
    moneda: 'HNL',
    max_pacientes: 1,
    veces_vendido: 0,
    activo: true,
  });
  const [insumoFormData, setInsumoFormData] = useState({
    codigo: '',
    nombre: '',
    descripcion: '',
    precio: 0,
    moneda: 'HNL',
    activo: true,
  });
  const [laboratorioFormData, setLaboratorioFormData] = useState({
    codigo: '',
    nombre: '',
    laboratorio_nombre: '',
    precio: 0,
    costo_laboratorio: 0,
    moneda: 'HNL',
    default_specialist_split_mode: null,
    default_specialist_split_value: null,
    activo: true,
  });
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [labSubView, setLabSubView] = useState<'catalogo' | 'ordenes'>('catalogo');
  const [recordsPerPagePref, setRecordsPerPagePref] = useState(25);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortBy, setSortBy] = useState<'nombre' | 'especialidad' | 'precio' | 'veces_realizado' | 'costo_laboratorio'>('nombre');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  
  // Treatment usage modal state
  const [showUsageModal, setShowUsageModal] = useState(false);
  const [selectedTreatmentUsage, setSelectedTreatmentUsage] = useState<Treatment | null>(null);
  const [treatmentUsageData, setTreatmentUsageData] = useState<any[]>([]);
  const [loadingUsageData, setLoadingUsageData] = useState(false);
  // Autocomplete states
  const [codigoSuggestions, setCodigoSuggestions] = useState<string[]>([]);
  const [showCodigoSuggestions, setShowCodigoSuggestions] = useState(false);
  const [promotionCodigoSuggestions, setPromotionCodigoSuggestions] = useState<string[]>([]);
  const [showPromotionCodigoSuggestions, setShowPromotionCodigoSuggestions] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();
  const { preferences: pagePrefs, loading: prefsLoading, updatePreferences: updatePagePrefs } = usePagePreferences('tratamientos');

  // List of dental specialties
  const specialties = [
    'Odontología General',
    'Ortodoncia',
    'Endodoncia',
    'Periodoncia',
    'Cirugía Oral y Maxilofacial',
    'Odontopediatría',
    'Rehabilitación Oral',
    'Implantología',
    'Operatoria',
    'Estetica',
    'Patología Bucal',
    'Radiología Dental',
    'Sal Pública Dental'
  ];

  useEffect(() => {
    loadTreatments();
    loadPromotions();
    loadPaquetes();
    loadInsumos();
    loadLaboratorios();
  }, []);

  const loadTreatments = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/tratamientos');
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      setTreatments(data);
    } catch (error) {
      console.error('Error loading treatments:', error);
      // Set empty array if API fails
      setTreatments([]);
    } finally {
      setLoading(false);
    }
  };

  const loadPromotions = async () => {
    try {
      // Add cache-busting timestamp to force fresh data
      const response = await fetch(`/api/promociones?t=${Date.now()}`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();

      // Deduplicate by ID to prevent duplicates in state
      const uniquePromotions = data.filter((promotion: any, index: number, self: any[]) =>
        index === self.findIndex((p: any) => p.id === promotion.id)
      );

      setPromotions(uniquePromotions);
    } catch (error) {
      console.error('Error loading promotions:', error);
      // Set empty array if API fails
      setPromotions([]);
    }
  };

  const loadPaquetes = async () => {
    try {
      const response = await fetch('/api/paquetes');
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      setPaquetes(data);
    } catch (error) {
      console.error('Error loading paquetes:', error);
      // Set empty array if API fails
      setPaquetes([]);
    }
  };

  const loadInsumos = async () => {
    try {
      const response = await fetch('/api/insumos');
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      setInsumos(data);
    } catch (error) {
      console.error('Error loading insumos:', error);
      setInsumos([]);
    }
  };

  const loadLaboratorios = async () => {
    try {
      // Load laboratorio catalog from dedicated laboratorios table
      const response = await fetch('/api/laboratorios');
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      setLaboratorios(data);

      // Load lab orders
      const ordersResponse = await fetch('/api/laboratorios-ordenes');
      if (ordersResponse.ok) {
        const ordersData = await ordersResponse.json();
        setLaboratoriosOrders(ordersData);
      } else {
        setLaboratoriosOrders([]);
      }
    } catch (error) {
      console.error('Error loading laboratorios:', error);
      setLaboratorios([]);
      setLaboratoriosOrders([]);
    }
  };

  // Initialize preferences from pagePrefs
  useEffect(() => {
    if (pagePrefs && !prefsLoading) {
      // Apply per-tab view mode (falls back to legacy global viewMode)
      const tabViewModes = pagePrefs.tabViewModes || {};
      const savedViewMode = tabViewModes[activeTab] || pagePrefs.viewMode;
      if (savedViewMode && savedViewMode !== viewMode) {
        setViewMode(savedViewMode);
      }
      if (pagePrefs.recordsPerPage && pagePrefs.recordsPerPage !== recordsPerPagePref) {
        setRecordsPerPagePref(pagePrefs.recordsPerPage);
      }
      if (pagePrefs.sortBy && pagePrefs.sortBy !== sortBy) {
        setSortBy(pagePrefs.sortBy);
      }
      if (pagePrefs.sortOrder && pagePrefs.sortOrder !== sortOrder) {
        setSortOrder(pagePrefs.sortOrder);
      }
    }
  }, [pagePrefs, prefsLoading, activeTab]); // Remove state variables from dependencies

  // Save view mode per tab with debouncing (like tabDateRanges in reports)
  useEffect(() => {
    if (!prefsLoading) {
      const tabViewModes = pagePrefs?.tabViewModes || {};
      if (tabViewModes[activeTab] !== viewMode) {
        const timeoutId = setTimeout(() => {
          updatePagePrefs({ tabViewModes: { ...tabViewModes, [activeTab]: viewMode } });
        }, 500);
        return () => clearTimeout(timeoutId);
      }
    }
  }, [viewMode, activeTab, prefsLoading, updatePagePrefs, pagePrefs?.tabViewModes]);

  useEffect(() => {
    if (!prefsLoading && recordsPerPagePref) {
      const timeoutId = setTimeout(() => {
        updatePagePrefs({ recordsPerPage: recordsPerPagePref });
      }, 500);
      return () => clearTimeout(timeoutId);
    }
  }, [recordsPerPagePref, prefsLoading, updatePagePrefs]);

  useEffect(() => {
    if (!prefsLoading) {
      const timeoutId = setTimeout(() => {
        updatePagePrefs({ sortBy });
      }, 500);
      return () => clearTimeout(timeoutId);
    }
  }, [sortBy, prefsLoading, updatePagePrefs]);

  useEffect(() => {
    if (!prefsLoading) {
      const timeoutId = setTimeout(() => updatePagePrefs({ sortOrder }), 500);
      return () => clearTimeout(timeoutId);
    }
  }, [sortOrder, prefsLoading, updatePagePrefs]);

  const isRehabilitacionOral = (especialidad: string | undefined) => {
    if (!especialidad) return false;
    const normalized = especialidad.trim().toLowerCase();
    return normalized === 'rehabilitación oral' || normalized === 'rehabilitacion oral';
  };

  const filteredTreatments = treatments.filter(treatment =>
    !isRehabilitacionOral(treatment.especialidad) &&
    (treatment.nombre?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    treatment.codigo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    treatment.especialidad?.toLowerCase().includes(searchTerm.toLowerCase()))
  ).sort((a, b) => {
    let comparison = 0;
    
    switch (sortBy) {
      case 'nombre':
        comparison = (a.nombre || '').localeCompare(b.nombre || '');
        break;
      case 'especialidad':
        comparison = (a.especialidad || '').localeCompare(b.especialidad || '');
        break;
      case 'precio':
        comparison = (a.precio || 0) - (b.precio || 0);
        break;
      case 'veces_realizado':
        comparison = (a.veces_realizado || 0) - (b.veces_realizado || 0);
        break;
    }
    
    return sortOrder === 'asc' ? comparison : -comparison;
  });

  const filteredPromotions = promotions.filter(promotion =>
    promotion.nombre?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    promotion.codigo?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredPaquetes = paquetes.filter(paquete =>
    paquete.nombre?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    paquete.codigo?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredInsumos = insumos.filter(insumo =>
    insumo.activo !== false &&
    (insumo.nombre?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    insumo.codigo?.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const filteredLaboratorios = laboratorios.filter(lab =>
    (lab.nombre?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    lab.codigo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    lab.laboratorio_nombre?.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // Pagination calculations
  const currentData = activeTab === 'tratamientos' ? filteredTreatments : 
                     activeTab === 'promociones' ? filteredPromotions : 
                     activeTab === 'paquetes' ? filteredPaquetes :
                     activeTab === 'insumos' ? filteredInsumos :
                     filteredLaboratorios;
  const totalRecords = currentData.length;
  const totalPages = Math.ceil(totalRecords / recordsPerPagePref);
  const startIndex = (currentPage - 1) * recordsPerPagePref;
  const endIndex = startIndex + recordsPerPagePref;
  const paginatedData = currentData.slice(startIndex, endIndex);

  // Reset to page 1 when search term, records per page, sort by, or sort order changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, recordsPerPagePref, sortBy, sortOrder]);

  // Function to load treatment usage data
  const loadTreatmentUsageData = async (treatmentId: number, treatmentData: Treatment) => {
    setLoadingUsageData(true);
    try {
      const { data: completedTreatments, error } = await supabase
        .from('tratamientos_realizados')
        .select(`
          *,
          tratamientos_completados!inner(
            id,
            paciente_id,
            fecha_cita,
            patients!inner(
              nombre_completo,
              numero_identidad,
              telefono,
              codigopais
            )
          )
        `)
        .eq('tratamiento_id', treatmentId);

      if (error) throw error;

      // Batch-fetch payments for ALL completed treatments at once
      const treatmentCompletedIds = (completedTreatments || []).map(
        (item: any) => item.tratamientos_completados.id
      );
      const { data: allPayments } = await supabase
        .from('payments')
        .select('monto_pago, moneda, tratamiento_completado_id')
        .in('tratamiento_completado_id', treatmentCompletedIds);

      const paymentsByTreatment: Record<string, any[]> = {};
      if (allPayments) {
        for (const pmt of allPayments) {
          if (!paymentsByTreatment[pmt.tratamiento_completado_id]) paymentsByTreatment[pmt.tratamiento_completado_id] = [];
          paymentsByTreatment[pmt.tratamiento_completado_id].push(pmt);
        }
      }

      const treatmentUsage = (completedTreatments || []).map((item: any) => {
        const tid = item.tratamientos_completados.id;
        const payments = paymentsByTreatment[tid] || [];
        const totalPaid = payments.reduce((sum: number, p: any) => sum + p.monto_pago, 0);

        return {
          patientName: item.tratamientos_completados.patients.nombre_completo,
          identificacion: item.tratamientos_completados.patients.numero_identidad || 'Sin identificación',
          phone: item.tratamientos_completados.patients.telefono,
          countryCode: item.tratamientos_completados.patients.codigopais,
          amountPaid: totalPaid,
          currency: payments[0]?.moneda || 'HNL',
          treatmentAmount: treatmentData?.precio || 0,
          treatmentCurrency: treatmentData?.moneda || 'HNL',
          date: item.tratamientos_completados.fecha_cita
        };
      });

      setTreatmentUsageData(treatmentUsage);
    } catch (error) {
      console.error('Error loading treatment usage data:', error);
      setTreatmentUsageData([]);
    } finally {
      setLoadingUsageData(false);
    }
  };

  // Function to open usage modal
  const openUsageModal = (treatment: Treatment) => {
    setSelectedTreatmentUsage(treatment);
    setShowUsageModal(true);
    setTreatmentUsageData([]); // Clear previous data
    loadTreatmentUsageData(treatment.id, treatment);
  };
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, recordsPerPagePref, activeTab]);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const handleRecordsPerPageChange = (value: number) => {
    setRecordsPerPagePref(value);
  };

  const getPaginationNumbers = () => {
    const pages = [];
    const maxVisiblePages = 5;
    
    if (totalPages <= maxVisiblePages) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      if (currentPage <= 3) {
        for (let i = 1; i <= 4; i++) {
          pages.push(i);
        }
        pages.push('...');
        pages.push(totalPages);
      } else if (currentPage >= totalPages - 2) {
        pages.push(1);
        pages.push('...');
        for (let i = totalPages - 3; i <= totalPages; i++) {
          pages.push(i);
        }
      } else {
        pages.push(1);
        pages.push('...');
        for (let i = currentPage - 1; i <= currentPage + 1; i++) {
          pages.push(i);
        }
        pages.push('...');
        pages.push(totalPages);
      }
    }
    
    return pages;
  };

  const handleAddTreatment = () => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setTreatmentFormData({
      codigo: '',
      nombre: '',
      especialidad: '',
      precio: 0,
      moneda: 'HNL',
      notas: '',
      veces_realizado: 0,
      activo: true,
      default_specialist_split_mode: null,
      default_specialist_split_value: null
    });
    setShowAddModal(true);
  };

  const handleAddPromotion = async () => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setPromotionFormData({
      codigo: '',
      nombre: '',
      descuento: 0,
      precio_original: 0,
      precio_promocional: 0,
      moneda: 'HNL', // Default currency
      fecha_inicio: '',
      fecha_fin: '',
      activo: true,
      veces_realizado: 0, // Reset counter to 0 for new promotions
    });
    
    // Auto-generate promotion code
    try {
      const nextCode = await TreatmentService.generateNextPromotionCode();
      setPromotionFormData(prev => ({ ...prev, codigo: nextCode }));
    } catch (error) {
      console.error('Error generating next promotion code:', error);
    }
    
    setShowAddModal(true);
  };

  const handleEditTreatment = (treatment: Treatment) => {
    setSelectedTreatment(treatment);
    setSelectedPromotion(null);
    setTreatmentFormData({
      codigo: treatment.codigo,
      nombre: treatment.nombre,
      especialidad: treatment.especialidad || '',
      precio: treatment.precio,
      moneda: treatment.moneda || 'HNL',
      notas: treatment.notas || '',
      veces_realizado: treatment.veces_realizado || 0,
      activo: treatment.activo !== false,
      default_specialist_split_mode: treatment.default_specialist_split_mode || null,
      default_specialist_split_value: treatment.default_specialist_split_value ?? null,
      doctor_id: treatment.doctor_id ?? null
    });
    // Clear autocomplete suggestions when editing
    setShowCodigoSuggestions(false);
    setCodigoSuggestions([]);
    setShowAddModal(true);
  };

  const handleEditPromotion = (promotion: Promotion) => {
    setSelectedPromotion(promotion);
    setSelectedTreatment(null);
    setPromotionFormData({
      codigo: promotion.codigo || '',
      nombre: promotion.nombre || '',
      descuento: promotion.descuento || 0,
      precio_original: promotion.precio_original || 0,
      precio_promocional: promotion.precio_promocional || 0,
      moneda: promotion.moneda || 'HNL',
      fecha_inicio: promotion.fecha_inicio || '',
      fecha_fin: promotion.fecha_fin || '',
      veces_realizado: promotion.veces_realizado || 0,
      activo: promotion.activo !== undefined ? promotion.activo : true
    });
    setShowAddModal(true);
  };

  const handleDeleteTreatment = (treatment: Treatment) => {
    setSelectedTreatment(treatment);
    setSelectedPromotion(null);
    setShowDeleteModal(true);
  };

  const handleDeletePromotion = (promotion: Promotion) => {
    setSelectedPromotion(promotion);
    setSelectedTreatment(null);
    setShowDeleteModal(true);
  };

  // Paquete handlers
  const handleAddPaquete = async () => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(null);
    
    // Reset form data for new paquete
    setPaqueteFormData({
      codigo: '',
      nombre: '',
      descripcion: '',
      precio_total: 0,
      moneda: 'HNL',
      max_pacientes: 1,
      veces_vendido: 0,
      activo: true,
    });
    
    // Auto-generate paquete code
    try {
      const nextCode = await TreatmentService.generateNextPaqueteCode();
      setPaqueteFormData(prev => ({ ...prev, codigo: nextCode }));
    } catch (error) {
      console.error('Error loading paquetes:', error);
    }
    
    // Load insumos
    try {
      const response = await fetch('/api/insumos');
      if (response.ok) {
        const insumosData = await response.json();
        setInsumos(insumosData);
      }
    } catch (error) {
      console.error('Error loading insumos:', error);
    }
    
    setShowAddModal(true);
  };

  const handleEditPaquete = (paquete: Paquete) => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(paquete);
    
    // Set form data with existing paquete data
    setPaqueteFormData({
      codigo: paquete.codigo,
      nombre: paquete.nombre,
      descripcion: paquete.descripcion || '',
      precio_total: paquete.precio_total,
      moneda: paquete.moneda,
      max_pacientes: paquete.max_pacientes,
      veces_vendido: paquete.veces_vendido,
      activo: paquete.activo !== false,
    });
    
    // Add paquete to selected treatments for form submission
    setSelectedTreatments([{
      id: paquete.id.toString(),
      tratamiento_completado_id: '', // Will be set when treatment is completed
      tratamiento_id: paquete.id,
      nombre_tratamiento: paquete.nombre,
      codigo_tratamiento: paquete.codigo,
      precio_original: paquete.precio_total,
      precio_final: paquete.precio_total,
      moneda: paquete.moneda,
      cantidad: 1,
      notas: paquete.descripcion || '',
      doctor_id: null,
      doctor_name: null
    }]);
    
    setShowAddModal(true);
  };

  const handleDeletePaquete = (paquete: Paquete) => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(paquete);
    setSelectedInsumo(null);
    setShowDeleteModal(true);
  };

  const handleDeleteInsumo = (insumo: any) => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(null);
    setSelectedInsumo(insumo);
    setShowDeleteModal(true);
  };

  const handleAddInsumo = async () => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(null);
    setSelectedInsumo(null);
    setInsumoFormData({
      codigo: '',
      nombre: '',
      descripcion: '',
      precio: 0,
      moneda: 'HNL',
      activo: true,
    });
    try {
      const response = await fetch('/api/insumos');
      if (response.ok) {
        const insumosData = await response.json();
        setInsumos(insumosData);
      }
    } catch (error) {
      console.error('Error loading insumos:', error);
    }
    setShowAddModal(true);
  };

  const handleEditInsumo = (insumo: any) => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(null);
    setSelectedInsumo(insumo);
    setInsumoFormData({
      codigo: insumo.codigo,
      nombre: insumo.nombre,
      descripcion: insumo.descripcion || '',
      precio: insumo.precio,
      moneda: insumo.moneda,
      activo: insumo.activo !== false,
    });
    setShowAddModal(true);
  };

  // Laboratorio handlers
  const handleAddLaboratorio = async () => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(null);
    setSelectedInsumo(null);
    setSelectedLaboratorio(null);
    setLaboratorioFormData({
      codigo: '',
      nombre: '',
      laboratorio_nombre: '',
      precio: 0,
      costo_laboratorio: 0,
      moneda: 'HNL',
      default_specialist_split_mode: null,
      default_specialist_split_value: null,
      activo: true,
    });

    // Auto-generate laboratorio code
    try {
      const nextCode = await TreatmentService.generateNextLaboratorioCode();
      setLaboratorioFormData(prev => ({ ...prev, codigo: nextCode }));
    } catch (error) {
      console.error('Error generating next laboratorio code:', error);
    }

    setShowAddModal(true);
  };

  const handleEditLaboratorio = (lab: any) => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(null);
    setSelectedInsumo(null);
    setSelectedLaboratorio(lab);
    setSelectedLaboratorioType('catalogo');
    setLaboratorioFormData({
      codigo: lab.codigo || '',
      nombre: lab.nombre || '',
      laboratorio_nombre: lab.laboratorio_nombre || '',
      precio: lab.precio || 0,
      costo_laboratorio: lab.costo_laboratorio || 0,
      moneda: lab.moneda || 'HNL',
      default_specialist_split_mode: lab.default_specialist_split_mode || null,
      default_specialist_split_value: lab.default_specialist_split_value ?? null,
      activo: lab.activo !== false,
    });
    setShowAddModal(true);
  };

  const handleDeleteLaboratorio = (lab: any) => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(null);
    setSelectedInsumo(null);
    setSelectedLaboratorio(lab);
    setSelectedLaboratorioType('catalogo');
    setShowDeleteModal(true);
  };

  const handleEditLaboratorioOrder = (order: any) => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(null);
    setSelectedInsumo(null);
    setSelectedLaboratorio(order);
    setSelectedLaboratorioType('orden');
    setLaboratorioFormData({
      codigo: order.codigo || '',
      nombre: order.nombre_trabajo || '',
      laboratorio_nombre: order.laboratorio || '',
      precio: 0,
      costo_laboratorio: 0,
      moneda: 'HNL',
      default_specialist_split_mode: null,
      default_specialist_split_value: null,
      activo: true,
    });
    setShowAddModal(true);
  };

  const handleDeleteLaboratorioOrder = (order: any) => {
    setSelectedTreatment(null);
    setSelectedPromotion(null);
    setSelectedPaquete(null);
    setSelectedInsumo(null);
    setSelectedLaboratorio(order);
    setSelectedLaboratorioType('orden');
    setShowDeleteModal(true);
  };

  // Autocomplete function for codigo
  const handleCodigoChange = (value: string) => {
    setTreatmentFormData({ ...treatmentFormData, codigo: value });
    
    if (value.length >= 2) {
      // Filter existing treatments based on codigo
      const suggestions = treatments
        .filter(t => t.codigo.toLowerCase().includes(value.toLowerCase()))
        .map(t => t.codigo)
        .slice(0, 5); // Limit to 5 suggestions
      
      setCodigoSuggestions(suggestions);
      setShowCodigoSuggestions(suggestions.length > 0);
    } else {
      setCodigoSuggestions([]);
      setShowCodigoSuggestions(false);
    }
  };

  const handleCodigoSelect = (codigo: string) => {
    const treatment = treatments.find(t => t.codigo === codigo);
    if (treatment) {
      setTreatmentFormData({
        codigo: treatment.codigo,
        nombre: treatment.nombre,
        especialidad: treatment.especialidad || '',
        precio: treatment.precio,
        moneda: treatment.moneda,
        notas: treatment.notas || '',
        veces_realizado: treatment.veces_realizado,
        activo: treatment.activo !== false,
        default_specialist_split_mode: treatment.default_specialist_split_mode || null,
        default_specialist_split_value: treatment.default_specialist_split_value ?? null
      });
    }
    setShowCodigoSuggestions(false);
    setCodigoSuggestions([]);
  };

  // Autocomplete function for promotion codigo
  const handlePromotionCodigoChange = (value: string) => {
    setPromotionFormData({ ...promotionFormData, codigo: value });
    
    if (value.length >= 2) {
      // Filter existing promotions based on codigo
      const suggestions = promotions
        .filter(p => p.codigo.toLowerCase().includes(value.toLowerCase()))
        .map(p => p.codigo)
        .slice(0, 5); // Limit to 5 suggestions
      
      setPromotionCodigoSuggestions(suggestions);
      setShowPromotionCodigoSuggestions(suggestions.length > 0);
    } else {
      setPromotionCodigoSuggestions([]);
      setShowPromotionCodigoSuggestions(false);
    }
  };

  const handlePromotionCodigoSelect = (codigo: string) => {
    const promotion = promotions.find(p => p.codigo === codigo);
    if (promotion) {
      setPromotionFormData({
        codigo: promotion.codigo,
        nombre: promotion.nombre,
        descuento: promotion.descuento,
        precio_original: promotion.precio_original,
        precio_promocional: promotion.precio_promocional,
        moneda: promotion.moneda,
        fecha_inicio: promotion.fecha_inicio,
        fecha_fin: promotion.fecha_fin,
        activo: promotion.activo,
        veces_realizado: promotion.veces_realizado
      });
    }
    setShowPromotionCodigoSuggestions(false);
    setPromotionCodigoSuggestions([]);
  };

  // Handle specialty change to auto-generate code for new treatments
  const handleSpecialtyChange = async (newSpecialty: string) => {
    setTreatmentFormData({ ...treatmentFormData, especialidad: newSpecialty });
    
    // Only auto-generate code for new treatments (not edits)
    if (!selectedTreatment && newSpecialty) {
      try {
        const nextCode = await TreatmentService.generateNextCode(newSpecialty);
        setTreatmentFormData(prev => ({ ...prev, codigo: nextCode }));
      } catch (error) {
        console.error('Error generating next code:', error);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      if (activeTab === 'tratamientos') {
        const splitMode = treatmentFormData.default_specialist_split_mode || null;
        const splitValue = Number(treatmentFormData.default_specialist_split_value);
        const hasDefaultSplit = Boolean(splitMode) && Number.isFinite(splitValue) && splitValue > 0;
        const normalizedSplitValue = hasDefaultSplit
          ? splitMode === 'percentage'
            ? Math.min(100, Math.max(0, splitValue))
            : Math.min(treatmentFormData.precio || 0, Math.max(0, splitValue))
          : null;

        const treatmentData = {
          codigo: treatmentFormData.codigo || '',
          nombre: treatmentFormData.nombre || '',
          especialidad: treatmentFormData.especialidad || '',
          precio: treatmentFormData.precio || 0,
          moneda: treatmentFormData.moneda || 'HNL',
          notas: treatmentFormData.notas || '',
          veces_realizado: treatmentFormData.veces_realizado || 0,
          activo: treatmentFormData.activo !== false,
          default_specialist_split_mode: hasDefaultSplit ? splitMode : null,
          default_specialist_split_value: normalizedSplitValue,
          doctor_id: userRole === 'doctor' ? (user?.id ?? null) : (treatmentFormData.doctor_id ?? null)
        };

        if (selectedTreatment) {
          // Edit existing treatment
          const response = await fetch(`/api/tratamientos/${selectedTreatment.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(treatmentData),
          });

          if (!response.ok) {
            throw new Error('Failed to update treatment');
          }

          const updatedTreatment = await response.json();
          setTreatments(prev => prev.map(t => 
            t.id === selectedTreatment.id ? updatedTreatment : t
          ));
        } else {
          // Add new treatment
          const response = await fetch('/api/tratamientos', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(treatmentData),
          });

          if (!response.ok) {
            throw new Error('Failed to create treatment');
          }

          const newTreatment = await response.json();
          setTreatments(prev => [...prev, newTreatment]);
        }
      } else if (activeTab === 'paquetes') {
        // Handle paquetes
        const paqueteData = {
          codigo: paqueteFormData.codigo || '',
          nombre: paqueteFormData.nombre || '',
          descripcion: paqueteFormData.descripcion || '',
          precio_total: paqueteFormData.precio_total || 0,
          moneda: paqueteFormData.moneda || 'HNL',
          max_pacientes: paqueteFormData.max_pacientes || 1,
          activo: paqueteFormData.activo !== false,
          veces_vendido: paqueteFormData.veces_vendido || 0
        };

        if (selectedPaquete) {
          // Edit existing paquete
          const response = await fetch(`/api/paquetes?id=${selectedPaquete.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(paqueteData),
          });

          if (!response.ok) {
            throw new Error('Failed to update paquete');
          }

          const updatedPaquete = await response.json();
          setPaquetes(prev => prev.map(p => 
            p.id === selectedPaquete.id ? updatedPaquete : p
          ));
        } else {
          // Add new paquete
          const response = await fetch('/api/paquetes', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(paqueteData),
          });

          if (!response.ok) {
            throw new Error('Failed to create paquete');
          }

          const newPaquete = await response.json();
          setPaquetes(prev => [...prev, newPaquete]);
        }

        // Reload paquetes to ensure data consistency
        await loadPaquetes();

        // Clear form and close modal
        setPaqueteFormData({
          codigo: '',
          nombre: '',
          descripcion: '',
          precio_total: 0,
          moneda: 'HNL',
          max_pacientes: 1,
          veces_vendido: 0,
          activo: true
        });
        setShowAddModal(false);
        setSelectedPaquete(null);

        // Reload paquetes to ensure data consistency
        await loadPaquetes();
      } else if (activeTab === 'insumos') {
        const insumoData = {
          codigo: insumoFormData.codigo || '',
          nombre: insumoFormData.nombre || '',
          descripcion: insumoFormData.descripcion || '',
          precio: insumoFormData.precio || 0,
          moneda: insumoFormData.moneda || 'HNL',
          activo: insumoFormData.activo !== false,
        };

        if (selectedInsumo) {
          const response = await fetch(`/api/insumos?id=${selectedInsumo.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(insumoData),
          });
          if (!response.ok) throw new Error('Failed to update insumo');
          const updatedInsumo = await response.json();
          setInsumos(prev => prev.map(i => i.id === selectedInsumo.id ? updatedInsumo : i));
        } else {
          const response = await fetch('/api/insumos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(insumoData),
          });
          if (!response.ok) throw new Error('Failed to create insumo');
          const newInsumo = await response.json();
          setInsumos(prev => [...prev, newInsumo]);
        }
        await loadInsumos();
        setInsumoFormData({ codigo: '', nombre: '', descripcion: '', precio: 0, moneda: 'HNL', activo: true });
        setShowAddModal(false);
        setSelectedInsumo(null);
        await loadInsumos();
      } else if (activeTab === 'laboratorios') {
        if (selectedLaboratorioType === 'orden' && selectedLaboratorio) {
          // Update an existing lab order
          const orderData = {
            nombre_trabajo: laboratorioFormData.nombre,
            laboratorio: laboratorioFormData.laboratorio_nombre || '',
          };
          const response = await fetch(`/api/laboratorios-ordenes?id=${selectedLaboratorio.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(orderData),
          });
          if (!response.ok) throw new Error('Failed to update lab order');
          const updated = await response.json();
          setLaboratoriosOrders(prev => prev.map(o => o.id === selectedLaboratorio.id ? updated : o));
        } else if (selectedLaboratorio) {
          // Update a laboratorio catalog item
          const laboratorioData: any = {
            codigo: laboratorioFormData.codigo || null,
            nombre: laboratorioFormData.nombre,
            especialidad: 'Rehabilitación Oral',
            laboratorio_nombre: laboratorioFormData.laboratorio_nombre || null,
            precio: laboratorioFormData.precio || 0,
            costo_laboratorio: laboratorioFormData.costo_laboratorio || 0,
            moneda: laboratorioFormData.moneda || 'HNL',
            descripcion: null,
            veces_realizado: 0,
            activo: laboratorioFormData.activo !== false,
            default_specialist_split_mode: laboratorioFormData.default_specialist_split_mode || null,
            default_specialist_split_value: laboratorioFormData.default_specialist_split_value ?? null,
          };
          if (userRole === 'doctor') {
            laboratorioData.doctor_id = user?.id ?? null;
          }
          const response = await fetch(`/api/laboratorios?id=${selectedLaboratorio.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(laboratorioData),
          });
          if (!response.ok) throw new Error('Failed to update laboratorio');
          const updated = await response.json();
          setLaboratorios(prev => prev.map(l => l.id === selectedLaboratorio.id ? updated : l));
        } else {
          // Create a new laboratorio catalog item
          const laboratorioData: any = {
            codigo: laboratorioFormData.codigo || null,
            nombre: laboratorioFormData.nombre,
            especialidad: 'Rehabilitación Oral',
            laboratorio_nombre: laboratorioFormData.laboratorio_nombre || null,
            precio: laboratorioFormData.precio || 0,
            costo_laboratorio: laboratorioFormData.costo_laboratorio || 0,
            moneda: laboratorioFormData.moneda || 'HNL',
            descripcion: null,
            veces_realizado: 0,
            activo: laboratorioFormData.activo !== false,
            default_specialist_split_mode: laboratorioFormData.default_specialist_split_mode || null,
            default_specialist_split_value: laboratorioFormData.default_specialist_split_value ?? null,
          };
          if (userRole === 'doctor') {
            laboratorioData.doctor_id = user?.id ?? null;
          }
          const response = await fetch('/api/laboratorios', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(laboratorioData),
          });
          if (!response.ok) throw new Error('Failed to create laboratorio');
          const newLab = await response.json();
          setLaboratorios(prev => [...prev, newLab]);
        }
        await loadLaboratorios();
        setLaboratorioFormData({
          codigo: '',
          nombre: '',
          laboratorio_nombre: '',
          precio: 0,
          costo_laboratorio: 0,
          moneda: 'HNL',
          default_specialist_split_mode: null,
          default_specialist_split_value: null,
          activo: true,
        });
        setShowAddModal(false);
        setSelectedLaboratorio(null);
        setSelectedLaboratorioType('catalogo');
      } else if (activeTab === 'promociones') {
        // Handle promotions
        const promotionData = {
          codigo: promotionFormData.codigo || '',
          nombre: promotionFormData.nombre || '',
          descuento: promotionFormData.descuento || 0,
          precio_original: promotionFormData.precio_original || 0,
          precio_promocional: promotionFormData.precio_promocional || 0,
          moneda: promotionFormData.moneda || 'HNL',
          fecha_inicio: promotionFormData.fecha_inicio || '',
          fecha_fin: promotionFormData.fecha_fin || '',
          activo: promotionFormData.activo !== false,
          veces_realizado: promotionFormData.veces_realizado || 0
        };

        if (selectedPromotion) {
          // Edit existing promotion
          const response = await fetch(`/api/promociones/${selectedPromotion.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(promotionData),
          });

          if (!response.ok) {
            throw new Error('Failed to update promotion');
          }

          const updatedPromotion = await response.json();

          // Reload promotions to ensure data consistency
          await loadPromotions();
        } else {
          // Add new promotion
          const response = await fetch('/api/promociones', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(promotionData),
          });

          if (!response.ok) {
            throw new Error('Failed to create promotion');
          }

          // Reload promotions to ensure data consistency
          await loadPromotions();
        }

        // Clear form data
        setPromotionFormData({
          codigo: '',
          nombre: '',
          descuento: 0,
          precio_original: 0,
          precio_promocional: 0,
          moneda: 'HNL', // Default currency
          fecha_inicio: '',
          fecha_fin: '',
          activo: true,
          veces_realizado: 0, // Reset counter to 0 for new promotions
        });
        setShowAddModal(false);
      }

      if (activeTab === 'tratamientos') {
        setTreatmentFormData({
          codigo: '',
          nombre: '',
          especialidad: '',
          precio: 0,
          moneda: 'HNL', // Default currency
          notas: '',
          veces_realizado: 0, // Reset counter to 0 for new treatments
          activo: true,
          default_specialist_split_mode: null,
          default_specialist_split_value: null
        });
      } else if (activeTab === 'promociones') {
        setPromotionFormData({
          codigo: '',
          nombre: '',
          descuento: 0,
          precio_original: 0,
          precio_promocional: 0,
          moneda: 'HNL', // Default currency
          fecha_inicio: '',
          fecha_fin: '',
          activo: true,
          veces_realizado: 0, // Reset counter to 0 for new promotions
        });
      } else if (activeTab === 'paquetes') {
        setPaqueteFormData({
          codigo: '',
          nombre: '',
          descripcion: '',
          precio_total: 0,
          moneda: 'HNL',
          max_pacientes: 1,
          veces_vendido: 0,
          activo: true,
        });
      } else if (activeTab === 'insumos') {
        setInsumoFormData({
          codigo: '',
          nombre: '',
          descripcion: '',
          precio: 0,
          moneda: 'HNL',
          activo: true,
        });
      } else if (activeTab === 'laboratorios') {
        setLaboratorioFormData({
          codigo: '',
          nombre: '',
          laboratorio_nombre: '',
          precio: 0,
          costo_laboratorio: 0,
          moneda: 'HNL',
          default_specialist_split_mode: null,
          default_specialist_split_value: null,
          activo: true,
        });
      }
    } catch (error) {
      console.error('Error submitting form:', error);
      // You could add error handling here, like showing a toast notification
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    try {
      if (activeTab === 'tratamientos' && selectedTreatment) {
        const response = await fetch(`/api/tratamientos/${selectedTreatment.id}`, {
          method: 'DELETE',
        });

        if (!response.ok) {
          throw new Error('Failed to delete treatment');
        }

        setTreatments(prev => prev.filter(t => t.id !== selectedTreatment.id));
      } else if (activeTab === 'promociones' && selectedPromotion) {
        const response = await fetch(`/api/promociones/${selectedPromotion.id}`, {
          method: 'DELETE',
        });

        if (!response.ok) {
          throw new Error('Failed to delete promotion');
        }

        // Reload promotions to ensure data consistency
        await loadPromotions();
      } else if (activeTab === 'paquetes' && selectedPaquete) {
        const response = await fetch(`/api/paquetes?id=${selectedPaquete.id}`, {
          method: 'DELETE',
        });

        if (!response.ok) {
          throw new Error('Failed to delete paquete');
        }

        setPaquetes(prev => prev.filter(p => p.id !== selectedPaquete.id));
        
        // Reload paquetes to ensure data consistency
        await loadPaquetes();
      } else if (activeTab === 'insumos' && selectedInsumo) {
        const response = await fetch(`/api/insumos?id=${selectedInsumo.id}`, {
          method: 'DELETE',
        });

        if (!response.ok) {
          throw new Error('Failed to delete insumo');
        }

        setInsumos(prev => prev.filter(i => i.id !== selectedInsumo.id));
        await loadInsumos();
      } else if (activeTab === 'laboratorios' && selectedLaboratorio) {
        if (selectedLaboratorioType === 'orden') {
          const response = await fetch(`/api/laboratorios-ordenes?id=${selectedLaboratorio.id}`, {
            method: 'DELETE',
          });

          if (!response.ok) {
            throw new Error('Failed to delete lab order');
          }

          setLaboratoriosOrders(prev => prev.filter(o => o.id !== selectedLaboratorio.id));
          await loadLaboratorios();
        } else {
          const response = await fetch(`/api/laboratorios?id=${selectedLaboratorio.id}`, {
            method: 'DELETE',
          });

          if (!response.ok) {
            throw new Error('Failed to delete laboratorio');
          }

          setLaboratorios(prev => prev.filter(l => l.id !== selectedLaboratorio.id));
          await loadLaboratorios();
        }
      }
      setShowDeleteModal(false);
      setSelectedTreatment(null);
      setSelectedPromotion(null);
      setSelectedPaquete(null);
      setSelectedInsumo(null);
      setSelectedLaboratorio(null);
      setSelectedLaboratorioType('catalogo');
    } catch (error) {
      console.error('Error deleting:', error);
      // You could show a toast notification here
    }
  };

  if (!isLoaded) {
    return (
      <div className='flex items-center justify-center min-h-screen'>
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
      </div>
    );
  }

  if (!userRole || (userRole !== 'admin' && userRole !== 'doctor' && userRole !== 'tech_support')) {
    return (
      <AccessDenied
        title="Acceso Denegado"
        message="No tienes permisos para acceder a la gestión de tratamientos."
        explanation="Esta área es exclusiva para administradores, doctores y personal de soporte técnico que pueden gestionar tratamientos activos."
        contactInfo="Si necesitas acceso, contacta a un administrador del sistema."
        onGoBack={() => window.history.back()}
      />
    );
  }

  const splitMode = treatmentFormData.default_specialist_split_mode || 'percentage';
  const splitValue = treatmentFormData.default_specialist_split_value;
  const hasDefaultSplit = Boolean(
    treatmentFormData.default_specialist_split_mode &&
    splitValue !== null &&
    Number.isFinite(Number(splitValue)) &&
    Number(splitValue) > 0
  );
  const splitPreview = hasDefaultSplit
    ? resolveTreatmentDefaultSplit(splitMode, Number(splitValue), treatmentFormData.precio || 0)
    : { percentage: 0, specialistAmount: 0, clinicAmount: 0 };

  const labSplitMode = laboratorioFormData.default_specialist_split_mode || 'percentage';
  const labSplitValue = laboratorioFormData.default_specialist_split_value;
  const labHasDefaultSplit = Boolean(
    laboratorioFormData.default_specialist_split_mode &&
    labSplitValue !== null &&
    Number.isFinite(Number(labSplitValue)) &&
    Number(labSplitValue) > 0
  );
  const labBase = (laboratorioFormData.precio || 0) - (laboratorioFormData.costo_laboratorio || 0);
  const labSplitPreview = labHasDefaultSplit
    ? resolveTreatmentDefaultSplit(labSplitMode, Number(labSplitValue), labBase)
    : { percentage: 0, specialistAmount: 0, clinicAmount: 0 };

  const labContent = labSubView === 'catalogo' ? (
        viewMode === 'grid' ? (
          <div className="p-4">
            {loading ? (
              <div className="flex justify-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
              </div>
            ) : filteredLaboratorios.length === 0 ? (
              <div className="text-center py-12 text-slate-500 dark:text-slate-400">
                <i className="fas fa-inbox text-4xl mb-4"></i>
                <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron trabajos de laboratorio</p>
                <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                  {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer servicio de laboratorio para comenzar'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {paginatedData.map((lab) => (
                  <div key={lab.id} className="bg-white/70 dark:bg-slate-900/60 border border-slate-900/[0.08] dark:border-white/[0.06] rounded-2xl shadow-sm hover:border-teal-500/40 dark:hover:border-teal-400/30 hover:bg-white/90 dark:hover:bg-white/[0.06] transition-all duration-200 p-5 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 tracking-tight uppercase">{lab.codigo}</span>
                        </div>
                        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">{lab.nombre}</h3>
                        {lab.laboratorio_nombre && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            <i className="fas fa-building mr-1 text-slate-400"></i>
                            Lab: {lab.laboratorio_nombre}
                          </div>
                        )}
                      </div>
                      <span className={`shrink-0 px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                        lab.activo
                          ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                          : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                      }`}>
                        {lab.activo ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {lab.laboratorio_nombre && (
                        <span className="px-2 py-1 inline-flex items-center justify-center text-center whitespace-nowrap text-xs font-semibold rounded-full border bg-slate-900/[0.04] text-slate-700 border-slate-900/10 dark:bg-white/[0.03] dark:text-slate-300 dark:border-white/10">
                          {lab.laboratorio_nombre}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="flex items-center gap-1">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{formatCurrency(lab.precio || 0, lab.moneda || 'HNL')}</span>
                        <span className="text-xs text-slate-500">Precio Paciente</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{formatCurrency(Number(lab.costo_laboratorio) || 0, lab.moneda || 'HNL')}</span>
                        <span className="text-xs text-slate-500">Costo Lab</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{lab.veces_realizado || 0}</span>
                      <span className="text-xs">veces realizado</span>
                      {(lab.veces_realizado || 0) > 0 && (
                        <button
                          onClick={() => openUsageModal(lab)}
                          className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-1.5 rounded-lg border border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] hover:text-teal-700 dark:hover:text-teal-400 transition-colors text-sm"
                          title="Ver uso del tratamiento"
                        >
                          <i className="fas fa-chart-line text-xs"></i>
                          <span className="text-xs shrink-0 whitespace-nowrap">Ver uso</span>
                        </button>
                      )}
                    </div>
                    <div className="mt-auto flex items-center gap-2 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                      <button
                        onClick={() => handleEditLaboratorio(lab)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-teal-500/20 dark:border-teal-400/25 text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm font-medium"
                        title="Editar trabajo de lab"
                      >
                        <i className="fas fa-edit"></i>
                        <span className="text-xs">Editar</span>
                      </button>
                      <button
                        onClick={() => handleDeleteLaboratorio(lab)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/20 dark:border-rose-400/25 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm font-medium"
                        title="Eliminar trabajo de lab"
                      >
                        <div className="w-4 h-4 flex items-center justify-center">
                          <AnimatedRubish />
                        </div>
                        <span className="text-xs">Eliminar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <table className="min-w-full table-fixed divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
            <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03]">
              <tr>
                <th className="px-6 py-3 text-left w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Código
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Nombre
                </th>
                <th className="px-6 py-3 text-left w-48 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Laboratorio
                </th>
                <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Precio Paciente
                </th>
                <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Costo Lab
                </th>
                <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Veces Realizado
                </th>
                <th className="px-6 py-3 text-left w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Estado
                </th>
                <th className="px-6 py-3 text-right w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center">
                    <div className="inline-flex items-center">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                      <span className="ml-2 text-slate-500">Cargando...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredLaboratorios.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                    <i className="fas fa-inbox text-4xl mb-4"></i>
                    <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron trabajos de laboratorio</p>
                    <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                      {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer servicio de laboratorio para comenzar'}
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedData.map((lab) => (
                  <tr key={lab.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {lab.codigo}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="block truncate min-w-0" title={lab.nombre}>
                          {lab.nombre}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                      {lab.laboratorio_nombre || '-'}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatCurrency(lab.precio || 0, lab.moneda || 'HNL')}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatCurrency(Number(lab.costo_laboratorio) || 0, lab.moneda || 'HNL')}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{lab.veces_realizado || 0}</span>
                        <span className="text-xs text-slate-500">veces</span>
                        {(lab.veces_realizado || 0) > 0 && (
                          <button
                            onClick={() => openUsageModal(lab)}
                            className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-1.5 rounded-lg border border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] hover:text-teal-700 dark:hover:text-teal-400 transition-colors text-sm"
                            title="Ver uso del tratamiento"
                          >
                            <i className="fas fa-chart-line text-xs"></i>
                            <span className="text-xs shrink-0 whitespace-nowrap">Ver uso</span>
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                        lab.activo
                          ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                          : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                      }`}>
                        {lab.activo ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleEditLaboratorio(lab)}
                          className="px-2 py-1.5 rounded-lg text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm"
                          title="Editar trabajo de lab"
                          aria-label="Editar trabajo de lab"
                        >
                          <i className="fas fa-edit"></i>
                        </button>
                        <button
                          onClick={() => handleDeleteLaboratorio(lab)}
                          className="px-2 py-1.5 rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm"
                          title="Eliminar trabajo de lab"
                          aria-label="Eliminar trabajo de lab"
                        >
                          <div className="w-4 h-4 flex items-center justify-center">
                            <AnimatedRubish />
                          </div>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )
      ) : (
        // Órdenes en Curso - Lab Work Tracking
        <div className="overflow-x-auto">
          <table className="min-w-full table-fixed divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
            <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03]">
              <tr>
                <th className="px-6 py-3 text-left w-40 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Paciente
                </th>
                <th className="px-6 py-3 text-left w-48 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Tratamiento / Trabajo
                </th>
                <th className="px-6 py-3 text-left w-40 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Laboratorio
                </th>
                <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Color / Guía
                </th>
                <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Fecha Envío
                </th>
                <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Entrega Estimada
                </th>
                <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Estado
                </th>
                <th className="px-6 py-3 text-right w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center">
                    <div className="inline-flex items-center">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                      <span className="ml-2 text-slate-500">Cargando...</span>
                    </div>
                  </td>
                </tr>
              ) : laboratoriosOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                    <i className="fas fa-inbox text-4xl mb-4"></i>
                    <p className="text-lg text-slate-900 dark:text-slate-100">No hay órdenes de laboratorio en curso</p>
                    <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                      Envía tu primer trabajo al laboratorio para comenzar a hacer seguimiento.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedData.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100">
                      {order.paciente_nombre || order.paciente_id || 'Sin paciente'}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100 truncate">
                      {order.nombre_trabajo}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                      {order.laboratorio}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                      {order.color_guia || '-'}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                      {order.fecha_envio ? formatDateForDisplay(order.fecha_envio, { includeTime: false }) : '-'}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                      {order.fecha_entrega_estimada ? formatDateForDisplay(order.fecha_entrega_estimada, { includeTime: false }) : '-'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                        order.estado === 'Entregado'
                          ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                          : order.estado === 'Listo para Prueba'
                          ? 'bg-blue-500/10 text-blue-700 border-blue-600/20 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/25'
                          : order.estado === 'En Laboratorio'
                          ? 'bg-amber-500/10 text-amber-700 border-amber-600/20 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/25'
                          : order.estado === 'Enviado'
                          ? 'bg-indigo-500/10 text-indigo-700 border-indigo-600/20 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/25'
                          : order.estado === 'Ajuste'
                          ? 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                          : 'bg-slate-900/[0.04] text-slate-700 border-slate-900/10 dark:bg-white/[0.03] dark:text-slate-300 dark:border-white/10'
                      }`}>
                        {order.estado}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <button
                        onClick={() => handleEditLaboratorioOrder(order)}
                        className="px-2 py-1.5 rounded-lg text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm"
                        title="Editar orden"
                        aria-label="Editar orden"
                      >
                        <i className="fas fa-edit"></i>
                      </button>
                      <button
                        onClick={() => handleDeleteLaboratorioOrder(order)}
                        className="px-2 py-1.5 rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm"
                        title="Eliminar orden"
                        aria-label="Eliminar orden"
                      >
                        <div className="w-4 h-4 flex items-center justify-center">
                          <AnimatedRubish />
                        </div>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )
  ;

  return (
    <div data-rr-block className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      {/* Search Bar - Moved up */}
      <div className="bg-white/80 dark:bg-slate-900/55 backdrop-blur-xl border border-slate-900/10 dark:border-white/10 shadow-sm mb-6">
            <div className="p-6">
              {/* Tabs */}
              <div className="border-b border-slate-900/[0.08] dark:border-white/[0.06] mb-4">
                <nav className="-mb-px flex space-x-8">
                  <button
                    onClick={() => setActiveTab('tratamientos')}
                    className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === 'tratamientos'
                        ? 'border-teal-500 text-teal-600 dark:text-teal-400'
                        : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-900/20 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:border-white/[0.06]'
                    }`}
                  >
                    <i className="fas fa-procedures mr-2"></i>
                    Tratamientos
                  </button>
                  <button
                    onClick={() => setActiveTab('promociones')}
                    className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === 'promociones'
                        ? 'border-teal-500 text-teal-600 dark:text-teal-400'
                        : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-900/20 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:border-white/[0.06]'
                    }`}
                  >
                    <i className="fas fa-tags mr-2"></i>
                    Promociones
                  </button>
                  <button
                    onClick={() => setActiveTab('paquetes')}
                    className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === 'paquetes'
                        ? 'border-teal-500 text-teal-600 dark:text-teal-400'
                        : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-900/20 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:border-white/[0.06]'
                    }`}
                  >
                    <i className="fas fa-box mr-2"></i>
                    Paquetes
                  </button>
                  <button
                    onClick={() => setActiveTab('insumos')}
                    className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === 'insumos'
                        ? 'border-teal-500 text-teal-600 dark:text-teal-400'
                        : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-900/20 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:border-white/[0.06]'
                    }`}
                  >
                    <i className="fas fa-syringe mr-2"></i>
                    Insumos
                  </button>
                  <button
                    onClick={() => setActiveTab('laboratorios')}
                    className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === 'laboratorios'
                        ? 'border-teal-500 text-teal-600 dark:text-teal-400'
                        : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-900/20 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:border-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <Microscope size={16} />
                      Laboratorios
                    </div>
                  </button>
                </nav>
              </div>
              
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex-1">
                  <div className="flex flex-col sm:flex-row gap-4">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        placeholder={activeTab === 'tratamientos' ? 'Buscar por nombre, código o especialidad...' : activeTab === 'laboratorios' ? 'Buscar por nombre, código o laboratorio...' : 'Buscar por nombre o código...'}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full px-4 py-3 pl-10 pr-10 border border-slate-900/15 dark:border-white/10 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/60 dark:focus:ring-teal-400/50 bg-white/70 dark:bg-white/[0.05] placeholder-slate-400 dark:placeholder-slate-500"
                      />
                      <i className="fas fa-search absolute left-3 top-3 text-slate-400"></i>
                    </div>
                    
                    {/* Sort Controls */}
                    {(activeTab === 'tratamientos' || activeTab === 'laboratorios') && (
                      <div className="flex items-center space-x-2">
                        <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Ordenar:</label>
                        <select
                          value={sortBy}
                          onChange={(e) => setSortBy(e.target.value as any)}
                          className="px-3 py-2 border border-slate-900/15 dark:border-white/10 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/60 dark:focus:ring-teal-400/50 bg-white/70 dark:bg-white/[0.05]"
                        >
                          <option value="nombre">Nombre</option>
                          {activeTab === 'tratamientos' && (
                            <>
                              <option value="especialidad">Especialidad</option>
                              <option value="precio">Precio</option>
                              <option value="veces_realizado">Veces Realizado</option>
                            </>
                          )}
                          {activeTab === 'laboratorios' && (
                            <>
                              <option value="costo_laboratorio">Costo Lab</option>
                              <option value="veces_realizado">Veces Realizado</option>
                            </>
                          )}
                        </select>
                        <button
                          onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
                          className="px-3 py-2 border border-slate-900/15 dark:border-white/10 rounded-xl text-slate-900 dark:text-slate-100 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] focus:outline-none focus:ring-2 focus:ring-teal-500/60 dark:focus:ring-teal-400/50 bg-white/70 dark:bg-white/[0.05]"
                        >
                          <i className={`fas fa-sort-${sortOrder === 'asc' ? 'up' : 'down'}`}></i>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="flex items-center gap-4">
                  {/* Add Button */}
                  <button
                    onClick={activeTab === 'tratamientos' ? handleAddTreatment : activeTab === 'promociones' ? handleAddPromotion : activeTab === 'paquetes' ? handleAddPaquete : activeTab === 'insumos' ? handleAddInsumo : handleAddLaboratorio}
                    className="inline-flex items-center px-4 py-2.5 bg-teal-500/10 text-teal-700 border border-teal-500/20 rounded-xl hover:bg-teal-500/20 dark:bg-teal-500/15 dark:text-teal-400 dark:border-teal-400/25 dark:hover:bg-teal-500/25 transition-colors"
                  >
                    <i className="fas fa-plus mr-2"></i>
                    {activeTab === 'tratamientos' ? 'Nuevo Tratamiento' : activeTab === 'promociones' ? 'Nueva Promoción' : activeTab === 'paquetes' ? 'Nuevo Paquete' : activeTab === 'insumos' ? 'Nuevo Insumo' : 'Nuevo Trabajo de Lab'}
                  </button>
                  
                  {/* View Toggle */}
                  <div className="flex items-center space-x-2 rounded-xl border border-slate-900/10 dark:border-white/10 bg-slate-900/[0.04] dark:bg-white/[0.02] p-0.5">
                    <button
                      onClick={() => setViewMode('grid')}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                        viewMode === 'grid' ? 'bg-white/60 dark:bg-white/[0.08] border-teal-500/30 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <i className="fas fa-th mr-2"></i>Cuadrícula
                    </button>
                    <button
                      onClick={() => setViewMode('list')}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                        viewMode === 'list' ? 'bg-white/60 dark:bg-white/[0.08] border-teal-500/30 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <i className="fas fa-list mr-2"></i>Lista
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Treatments/Promotions Table */}
          <div className="bg-white/80 dark:bg-slate-900/55 backdrop-blur-xl border border-slate-900/10 dark:border-white/10 shadow-sm overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              {activeTab === 'tratamientos' ? (
                viewMode === 'grid' ? (
                  <div className="p-4">
                    {loading ? (
                      <div className="flex justify-center py-12">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                      </div>
                    ) : filteredTreatments.length === 0 ? (
                      <div className="text-center py-12 text-slate-500 dark:text-slate-400">
                        <i className="fas fa-inbox text-4xl mb-4"></i>
                        <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron tratamientos</p>
                        <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                          {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer tratamiento para comenzar'}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {paginatedData.map((treatment) => (
                          <div key={treatment.id} className="bg-white/70 dark:bg-slate-900/60 border border-slate-900/[0.08] dark:border-white/[0.06] rounded-2xl shadow-sm hover:border-teal-500/40 dark:hover:border-teal-400/30 hover:bg-white/90 dark:hover:bg-white/[0.06] transition-all duration-200 p-5 flex flex-col gap-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 tracking-tight uppercase">{treatment.codigo}</span>
                                  {treatment.notas && (
                                    <i className="fas fa-sticky-note text-amber-500 text-sm cursor-help" title={`Notas: ${treatment.notas}`}></i>
                                  )}
                                </div>
                                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">{treatment.nombre}</h3>
                              </div>
                              <span className={`shrink-0 px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                                treatment.activo
                                  ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                  : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                              }`}>
                                {treatment.activo ? 'Activo' : 'Inactivo'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-1 inline-flex items-center justify-center text-center whitespace-nowrap text-xs font-semibold rounded-full border bg-slate-900/[0.04] text-slate-700 border-slate-900/10 dark:bg-white/[0.03] dark:text-slate-300 dark:border-white/10">
                                {treatment.especialidad}
                              </span>
                              {formatDefaultSplitBadge(treatment) ? (
                              <span className="px-2 py-1 inline-flex items-center justify-center text-center whitespace-nowrap text-xs font-medium rounded-full border bg-teal-500/10 text-teal-700 border-teal-600/20 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-400/25">
                                {formatDefaultSplitBadge(treatment)}
                              </span>
                              ) : null}
                            </div>
                            <div className="text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                              {formatCurrency(treatment.precio, treatment.moneda)}
                            </div>
                            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                              <span className="font-medium text-slate-900 dark:text-slate-100">{treatment.veces_realizado}</span>
                              <span className="text-xs">veces realizado</span>
                              {treatment.veces_realizado > 0 && (
                                <button
                                  onClick={() => openUsageModal(treatment)}
                                  className="                                  inline-flex items-center gap-1 whitespace-nowrap px-2 py-1.5 rounded-lg border border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] hover:text-teal-700 dark:hover:text-teal-400 transition-colors text-sm"
                                  title="Ver uso del tratamiento"
                                >
                                  <i className="fas fa-chart-line text-xs"></i>
                                  <span className="text-xs shrink-0 whitespace-nowrap">Ver uso</span>
                                </button>
                              )}
                            </div>
                            <div className="mt-auto flex items-center gap-2 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                              <button
                                onClick={() => handleEditTreatment(treatment)}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-teal-500/20 dark:border-teal-400/25 text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm font-medium"
                                title="Editar tratamiento"
                              >
                                <i className="fas fa-edit"></i>
                                <span className="text-xs">Editar</span>
                              </button>
                              <button
                                onClick={() => handleDeleteTreatment(treatment)}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/20 dark:border-rose-400/25 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm font-medium"
                                title="Eliminar tratamiento"
                              >
                                <div className="w-4 h-4 flex items-center justify-center">
                                  <AnimatedRubish />
                                </div>
                                <span className="text-xs">Eliminar</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                <table className="min-w-full table-fixed divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                  <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03]">
                    <tr>
                      <th className="px-6 py-3 text-left w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Código
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Nombre
                      </th>
                      <th className="px-6 py-3 text-left w-48 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Especialidad
                      </th>
                      <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Precio
                      </th>
                      <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Veces Realizado
                      </th>
                      <th className="px-6 py-3 text-left w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Estado
                      </th>
                      <th className="px-6 py-3 text-right w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-12 text-center">
                          <div className="inline-flex items-center">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                            <span className="ml-2 text-slate-500">Cargando...</span>
                          </div>
                        </td>
                      </tr>
                    ) : filteredTreatments.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                          <i className="fas fa-inbox text-4xl mb-4"></i>
                          <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron tratamientos</p>
                          <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                            {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer tratamiento para comenzar'}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      paginatedData.map((treatment) => (
                        <tr key={treatment.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                            {treatment.codigo}
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="block truncate min-w-0" title={treatment.nombre}>
                                {treatment.nombre}
                              </span>
                              {treatment.notas && (
                                <i 
                                  className="fas fa-sticky-note text-amber-500 text-sm cursor-help shrink-0" 
                                  title={`Notas: ${treatment.notas}`}
                                ></i>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-1 inline-flex items-center justify-center text-center whitespace-nowrap text-xs font-semibold rounded-full border bg-slate-900/[0.04] text-slate-700 border-slate-900/10 dark:bg-white/[0.03] dark:text-slate-300 dark:border-white/10">
                                {treatment.especialidad}
                              </span>
                              {formatDefaultSplitBadge(treatment) ? (
                              <span className="px-2 py-1 inline-flex items-center justify-center text-center whitespace-nowrap text-xs font-medium rounded-full border bg-teal-500/10 text-teal-700 border-teal-600/20 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-400/25">
                                {formatDefaultSplitBadge(treatment)}
                              </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatCurrency(treatment.precio, treatment.moneda)}
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{treatment.veces_realizado}</span>
                              <span className="text-xs text-slate-500">veces</span>
                              {treatment.veces_realizado > 0 && (
                                <button
                                  onClick={() => openUsageModal(treatment)}
                                  className="                                  inline-flex items-center gap-1 whitespace-nowrap px-2 py-1.5 rounded-lg border border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] hover:text-teal-700 dark:hover:text-teal-400 transition-colors text-sm"
                                  title="Ver uso del tratamiento"
                                >
                                  <i className="fas fa-chart-line text-xs"></i>
                                  <span className="text-xs shrink-0 whitespace-nowrap">Ver uso</span>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                              treatment.activo 
                                ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                            }`}>
                              {treatment.activo ? 'Activo' : 'Inactivo'}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <button
                                onClick={() => handleEditTreatment(treatment)}
                                className="px-2 py-1.5 rounded-lg text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm"
                                title="Editar tratamiento"
                                aria-label="Editar tratamiento"
                              >
                                <i className="fas fa-edit"></i>
                              </button>
                              <button
                                onClick={() => handleDeleteTreatment(treatment)}
                                className="px-2 py-1.5 rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm"
                                title="Eliminar tratamiento"
                                aria-label="Eliminar tratamiento"
                              >
                                <div className="w-4 h-4 flex items-center justify-center">
                                  <AnimatedRubish />
                                </div>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                )
              ) : activeTab === 'promociones' ? (
                viewMode === 'grid' ? (
                  <div className="p-4">
                    {loading ? (
                      <div className="flex justify-center py-12">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                      </div>
                    ) : filteredPromotions.length === 0 ? (
                      <div className="text-center py-12 text-slate-500 dark:text-slate-400">
                        <i className="fas fa-inbox text-4xl mb-4"></i>
                        <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron promociones</p>
                        <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                          {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primera promoción para comenzar'}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {paginatedData.map((promotion) => (
                          <div key={promotion.id} className="bg-white/70 dark:bg-slate-900/60 border border-slate-900/[0.08] dark:border-white/[0.06] rounded-2xl shadow-sm hover:border-teal-500/40 dark:hover:border-teal-400/30 hover:bg-white/90 dark:hover:bg-white/[0.06] transition-all duration-200 p-5 flex flex-col gap-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 tracking-tight uppercase">{promotion.codigo}</span>
                                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">{promotion.nombre}</h3>
                              </div>
                              <span className={`shrink-0 px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                                promotion.activo
                                  ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                  : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                              }`}>
                                {promotion.activo ? 'Activa' : 'Inactiva'}
                              </span>
                            </div>
                            <span className="self-start px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25">
                              {promotion.descuento}% OFF
                            </span>
                            <div>
                              <div className="text-sm text-slate-500 line-through dark:text-slate-400">{formatCurrency(promotion.precio_original, promotion.moneda)}</div>
                              <div className="text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">{formatCurrency(promotion.precio_promocional, promotion.moneda)}</div>
                            </div>
                            <div className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                              <span className="font-medium text-slate-900 dark:text-slate-100">{promotion.veces_realizado}</span>
                              <span className="text-xs">veces</span>
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              <div>Desde: {promotion.fecha_inicio}</div>
                              <div>Hasta: {promotion.fecha_fin}</div>
                            </div>
                            <div className="mt-auto flex items-center gap-2 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                              <button
                                onClick={() => handleEditPromotion(promotion)}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-teal-500/20 dark:border-teal-400/25 text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm font-medium"
                                title="Editar promoción"
                              >
                                <i className="fas fa-edit"></i>
                                <span className="text-xs">Editar</span>
                              </button>
                              <button
                                onClick={() => handleDeletePromotion(promotion)}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/20 dark:border-rose-400/25 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm font-medium"
                                title="Eliminar promoción"
                              >
                                <div className="w-4 h-4 flex items-center justify-center">
                                  <AnimatedRubish />
                                </div>
                                <span className="text-xs">Eliminar</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                <table className="min-w-full table-fixed divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                  <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03]">
                    <tr>
                      <th className="px-6 py-3 text-left w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Código
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Nombre
                      </th>
                      <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Descuento
                      </th>
                      <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Precio Original
                      </th>
                      <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Precio Promocional
                      </th>
                      <th className="px-6 py-3 text-left w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Veces Realizado
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Vigencia
                      </th>
                      <th className="px-6 py-3 text-left w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Estado
                      </th>
                      <th className="px-6 py-3 text-right w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                    {loading ? (
                      <tr>
                        <td colSpan={9} className="px-6 py-12 text-center">
                          <div className="inline-flex items-center">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                            <span className="ml-2 text-slate-500">Cargando...</span>
                          </div>
                        </td>
                      </tr>
                    ) : filteredPromotions.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                          <i className="fas fa-inbox text-4xl mb-4"></i>
                          <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron promociones</p>
                          <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                            {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primera promoción para comenzar'}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      paginatedData.map((promotion) => (
                        <tr key={promotion.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                            {promotion.codigo}
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100 truncate">
                            {promotion.nombre}
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100">
                            <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25">
                              {promotion.descuento}% OFF
                            </span>
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                            <span className="line-through">{formatCurrency(promotion.precio_original, promotion.moneda)}</span>
                          </td>
                          <td className="px-6 py-4 text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatCurrency(promotion.precio_promocional, promotion.moneda)}
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100">
                            <div className="flex items-center">
                              <span className="font-medium">{promotion.veces_realizado}</span>
                              <span className="ml-2 text-xs text-slate-500">veces</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                            <div>
                              <div>Desde: {promotion.fecha_inicio}</div>
                              <div>Hasta: {promotion.fecha_fin}</div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                              promotion.activo 
                                ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                            }`}>
                              {promotion.activo ? 'Activa' : 'Inactiva'}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                            <button
                              onClick={() => handleEditPromotion(promotion)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-teal-500/20 dark:border-teal-400/25 text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm font-medium mr-2"
                              title="Editar promoción"
                            >
                              <i className="fas fa-edit"></i>
                              <span className="text-xs">Editar</span>
                            </button>
                            <button
                              onClick={() => handleDeletePromotion(promotion)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/20 dark:border-rose-400/25 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm font-medium"
                              title="Eliminar promoción"
                            >
                              <div className="w-4 h-4 flex items-center justify-center">
                                <AnimatedRubish />
                              </div>
                              <span className="text-xs">Eliminar</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                )
              ) : activeTab === 'paquetes' ? (
                viewMode === 'grid' ? (
                  <div className="p-4">
                    {loading ? (
                      <div className="flex justify-center py-12">
                        <LoadingAnimation />
                      </div>
                    ) : filteredPaquetes.length === 0 ? (
                      <div className="text-center py-12 text-slate-500 dark:text-slate-400">
                        <i className="fas fa-inbox text-4xl mb-4"></i>
                        <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron paquetes</p>
                        <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                          {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer paquete para comenzar'}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {paginatedData.map((paquete) => (
                          <div key={paquete.id} className="bg-white/70 dark:bg-slate-900/60 border border-slate-900/[0.08] dark:border-white/[0.06] rounded-2xl shadow-sm hover:border-teal-500/40 dark:hover:border-teal-400/30 hover:bg-white/90 dark:hover:bg-white/[0.06] transition-all duration-200 p-5 flex flex-col gap-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 tracking-tight uppercase">{paquete.codigo}</span>
                                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">{paquete.nombre}</h3>
                                {paquete.descripcion && (
                                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{paquete.descripcion}</div>
                                )}
                              </div>
                              <span className={`shrink-0 px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                                paquete.activo
                                  ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                  : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                              }`}>
                                {paquete.activo ? 'Activo' : 'Inactivo'}
                              </span>
                            </div>
                            <div className="text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">{formatCurrency(paquete.precio_total, paquete.moneda)}</div>
                            <div className="flex items-center gap-4 text-sm text-slate-500 dark:text-slate-400">
                              <div className="flex items-center">
                                <i className="fas fa-users text-slate-400 mr-2"></i>
                                <span className="font-medium text-slate-900 dark:text-slate-100">{paquete.max_pacientes}</span>
                                <span className="ml-1 text-xs">máx</span>
                              </div>
                              <div className="flex items-center">
                                <span className="font-medium text-slate-900 dark:text-slate-100">{paquete.veces_vendido}</span>
                                <span className="ml-1 text-xs text-slate-500">vendidos</span>
                              </div>
                            </div>
                            <div className="mt-auto flex items-center gap-2 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                              <button
                                onClick={() => handleEditPaquete(paquete)}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-teal-500/20 dark:border-teal-400/25 text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm font-medium"
                                title="Editar paquete"
                              >
                                <i className="fas fa-edit"></i>
                                <span className="text-xs">Editar</span>
                              </button>
                              <button
                                onClick={() => handleDeletePaquete(paquete)}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/20 dark:border-rose-400/25 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm font-medium"
                                title="Eliminar paquete"
                              >
                                <div className="w-4 h-4 flex items-center justify-center">
                                  <AnimatedRubish />
                                </div>
                                <span className="text-xs">Eliminar</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full table-fixed divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                    <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03]">
                      <tr>
                        <th className="px-6 py-3 text-left w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Código
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Nombre
                        </th>
                        <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Precio Total
                        </th>
                        <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Max. Pacientes
                        </th>
                        <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Veces Vendido
                        </th>
                        <th className="px-6 py-3 text-left w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Estado
                        </th>
                        <th className="px-6 py-3 text-right w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Acciones
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                      {loading ? (
                        <tr>
                          <td colSpan={7} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                            <LoadingAnimation />
                          </td>
                        </tr>
                      ) : filteredPaquetes.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                            <i className="fas fa-inbox text-4xl mb-4"></i>
                            <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron paquetes</p>
                            <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                              {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer paquete para comenzar'}
                            </p>
                          </td>
                        </tr>
                      ) : (
                        paginatedData.map((paquete) => (
                          <tr key={paquete.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                            <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                              {paquete.codigo}
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100 truncate">
                              <div>
                                <div className="font-medium">{paquete.nombre}</div>
                                {paquete.descripcion && (
                                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                    {paquete.descripcion}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatCurrency(paquete.precio_total, paquete.moneda)}
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100">
                              <div className="flex items-center">
                                <i className="fas fa-users text-slate-400 mr-2"></i>
                                <span className="font-medium">{paquete.max_pacientes}</span>
                              </div>
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100">
                              <div className="flex items-center">
                                <span className="font-medium">{paquete.veces_vendido}</span>
                                <span className="ml-2 text-xs text-slate-500">veces</span>
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                                paquete.activo 
                                  ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                  : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                              }`}>
                                {paquete.activo ? 'Activo' : 'Inactivo'}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                              <button
                                onClick={() => handleEditPaquete(paquete)}
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-teal-500/20 dark:border-teal-400/25 text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm font-medium mr-2"
                                title="Editar paquete"
                              >
                                <i className="fas fa-edit"></i>
                                <span className="text-xs">Editar</span>
                              </button>
                              <button
                                onClick={() => handleDeletePaquete(paquete)}
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/20 dark:border-rose-400/25 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm font-medium"
                                title="Eliminar paquete"
                              >
                                <div className="w-4 h-4 flex items-center justify-center">
                                  <AnimatedRubish />
                                </div>
                                <span className="text-xs">Eliminar</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                )
              ) : activeTab === 'insumos' ? (
                viewMode === 'grid' ? (
                  <div className="p-4">
                    {loading ? (
                      <div className="flex justify-center py-12">
                        <LoadingAnimation />
                      </div>
                    ) : filteredInsumos.length === 0 ? (
                      <div className="text-center py-12 text-slate-500 dark:text-slate-400">
                        <i className="fas fa-inbox text-4xl mb-4"></i>
                        <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron insumos</p>
                        <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                          {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer insumo para comenzar'}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {paginatedData.map((insumo) => (
                          <div key={insumo.id} className="bg-white/70 dark:bg-slate-900/60 border border-slate-900/[0.08] dark:border-white/[0.06] rounded-2xl shadow-sm hover:border-teal-500/40 dark:hover:border-teal-400/30 hover:bg-white/90 dark:hover:bg-white/[0.06] transition-all duration-200 p-5 flex flex-col gap-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 tracking-tight uppercase">{insumo.codigo}</span>
                                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">{insumo.nombre}</h3>
                                {insumo.descripcion && (
                                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{insumo.descripcion}</div>
                                )}
                              </div>
                              <span className={`shrink-0 px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                                insumo.activo
                                  ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                  : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                              }`}>
                                {insumo.activo ? 'Activo' : 'Inactivo'}
                              </span>
                            </div>
                            <div className="text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">{formatCurrency(insumo.precio, insumo.moneda)}</div>
                            <div className="mt-auto flex items-center gap-2 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                              <button
                                onClick={() => handleEditInsumo(insumo)}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-teal-500/20 dark:border-teal-400/25 text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm font-medium"
                                title="Editar insumo"
                              >
                                <i className="fas fa-edit"></i>
                                <span className="text-xs">Editar</span>
                              </button>
                              <button
                                onClick={() => handleDeleteInsumo(insumo)}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/20 dark:border-rose-400/25 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm font-medium"
                                title="Eliminar insumo"
                              >
                                <div className="w-4 h-4 flex items-center justify-center">
                                  <AnimatedRubish />
                                </div>
                                <span className="text-xs">Eliminar</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full table-fixed divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                    <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03]">
                      <tr>
                        <th className="px-6 py-3 text-left w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Código</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Nombre</th>
                        <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Precio</th>
                        <th className="px-6 py-3 text-left w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Estado</th>
                        <th className="px-6 py-3 text-right w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                      {loading ? (
                        <tr>
                          <td colSpan={5} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                            <LoadingAnimation />
                          </td>
                        </tr>
                      ) : filteredInsumos.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                            <i className="fas fa-inbox text-4xl mb-4"></i>
                            <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron insumos</p>
                            <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                              {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer insumo para comenzar'}
                            </p>
                          </td>
                        </tr>
                      ) : (
                        paginatedData.map((insumo) => (
                          <tr key={insumo.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                            <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">{insumo.codigo}</td>
                            <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100 truncate">
                              <div>
                                <div className="font-medium">{insumo.nombre}</div>
                                {insumo.descripcion && (
                                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{insumo.descripcion}</div>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatCurrency(insumo.precio, insumo.moneda)}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                                insumo.activo
                                  ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                  : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                              }`}>
                                {insumo.activo ? 'Activo' : 'Inactivo'}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                              <button onClick={() => handleEditInsumo(insumo)} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-teal-500/20 dark:border-teal-400/25 text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm font-medium mr-2" title="Editar insumo">
                                <i className="fas fa-edit"></i>
                                <span className="text-xs">Editar</span>
                              </button>
                              <button onClick={() => handleDeleteInsumo(insumo)} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/20 dark:border-rose-400/25 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm font-medium" title="Eliminar insumo">
                                <div className="w-4 h-4 flex items-center justify-center">
                                  <AnimatedRubish />
                                </div>
                                <span className="text-xs">Eliminar</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                )
              ) : activeTab === 'laboratorios' ? (
                <>
                  <div className="flex items-center space-x-2 rounded-xl border border-slate-900/10 dark:border-white/10 bg-slate-900/[0.04] dark:bg-white/[0.02] p-0.5 mb-4">
                    <button
                      onClick={() => setLabSubView('catalogo')}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                        labSubView === 'catalogo' ? 'bg-white/60 dark:bg-white/[0.08] border-teal-500/30 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <i className="fas fa-box mr-2"></i>Catálogo
                    </button>
                    <button
                      onClick={() => setLabSubView('ordenes')}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                        labSubView === 'ordenes' ? 'bg-white/60 dark:bg-white/[0.08] border-teal-500/30 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <i className="fas fa-clipboard-list mr-2"></i>Órdenes en Curso
                    </button>
                  </div>
                  {labSubView === 'catalogo' ? (
                    viewMode === 'grid' ? (
                      <div className="p-4">
                        {loading ? (
                          <div className="flex justify-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                          </div>
                        ) : filteredLaboratorios.length === 0 ? (
                          <div className="text-center py-12 text-slate-500 dark:text-slate-400">
                            <i className="fas fa-inbox text-4xl mb-4"></i>
                            <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron trabajos de laboratorio</p>
                            <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                              {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer servicio de laboratorio para comenzar'}
                            </p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {paginatedData.map((lab) => (
                              <div key={lab.id} className="bg-white/70 dark:bg-slate-900/60 border border-slate-900/[0.08] dark:border-white/[0.06] rounded-2xl shadow-sm hover:border-teal-500/40 dark:hover:border-teal-400/30 hover:bg-white/90 dark:hover:bg-white/[0.06] transition-all duration-200 p-5 flex flex-col gap-3">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 tracking-tight uppercase">{lab.codigo}</span>
                                    </div>
                                    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">{lab.nombre}</h3>
                                    {lab.laboratorio_nombre && (
                                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                        <i className="fas fa-building mr-1 text-slate-400"></i>
                                        Lab: {lab.laboratorio_nombre}
                                      </div>
                                    )}
                                  </div>
                                  <span className={`shrink-0 px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                                    lab.activo
                                      ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                      : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                                  }`}>
                                    {lab.activo ? 'Activo' : 'Inactivo'}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {lab.laboratorio_nombre && (
                                    <span className="px-2 py-1 inline-flex items-center justify-center text-center whitespace-nowrap text-xs font-semibold rounded-full border bg-slate-900/[0.04] text-slate-700 border-slate-900/10 dark:bg-white/[0.03] dark:text-slate-300 dark:border-white/10">
                                      {lab.laboratorio_nombre}
                                    </span>
                                  )}
                                </div>
                                <div className="grid grid-cols-2 gap-2 text-sm">
                                  <div className="flex items-center gap-1">
                                    <span className="font-medium text-slate-900 dark:text-slate-100">{formatCurrency(lab.precio || 0, lab.moneda || 'HNL')}</span>
                                    <span className="text-xs text-slate-500">Precio Paciente</span>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <span className="font-medium text-slate-900 dark:text-slate-100">{formatCurrency(Number(lab.costo_laboratorio) || 0, lab.moneda || 'HNL')}</span>
                                    <span className="text-xs text-slate-500">Costo Lab</span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                                  <span className="font-medium text-slate-900 dark:text-slate-100">{lab.veces_realizado || 0}</span>
                                  <span className="text-xs">veces realizado</span>
                                  {(lab.veces_realizado || 0) > 0 && (
                                    <button
                                      onClick={() => openUsageModal(lab)}
                                      className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-1.5 rounded-lg border border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] hover:text-teal-700 dark:hover:text-teal-400 transition-colors text-sm"
                                      title="Ver uso del tratamiento"
                                    >
                                      <i className="fas fa-chart-line text-xs"></i>
                                      <span className="text-xs shrink-0 whitespace-nowrap">Ver uso</span>
                                    </button>
                                  )}
                                </div>
                                <div className="mt-auto flex items-center gap-2 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                                  <button
                                    onClick={() => handleEditLaboratorio(lab)}
                                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-teal-500/20 dark:border-teal-400/25 text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm font-medium"
                                    title="Editar trabajo de lab"
                                  >
                                    <i className="fas fa-edit"></i>
                                    <span className="text-xs">Editar</span>
                                  </button>
                                  <button
                                    onClick={() => handleDeleteLaboratorio(lab)}
                                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/20 dark:border-rose-400/25 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm font-medium"
                                    title="Eliminar trabajo de lab"
                                  >
                                    <div className="w-4 h-4 flex items-center justify-center">
                                      <AnimatedRubish />
                                    </div>
                                    <span className="text-xs">Eliminar</span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <table className="min-w-full table-fixed divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                        <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03]">
                          <tr>
                            <th className="px-3 py-2 text-left w-16 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Código
                            </th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Nombre
                            </th>
                            <th className="px-3 py-2 text-left w-40 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Laboratorio
                            </th>
                            <th className="px-3 py-2 text-left w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Precio
                            </th>
                            <th className="px-3 py-2 text-left w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Costo Lab
                            </th>
                            <th className="px-3 py-2 text-left w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Veces
                            </th>
                            <th className="px-3 py-2 text-left w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Estado
                            </th>
                            <th className="px-3 py-2 text-right w-20 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Acciones
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                          {loading ? (
                            <tr>
                              <td colSpan={8} className="px-3 py-12 text-center">
                                <div className="inline-flex items-center">
                                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                                  <span className="ml-2 text-slate-500">Cargando...</span>
                                </div>
                              </td>
                            </tr>
                          ) : filteredLaboratorios.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-3 py-12 text-center text-slate-500 dark:text-slate-400">
                                <i className="fas fa-inbox text-4xl mb-4"></i>
                                <p className="text-lg text-slate-900 dark:text-slate-100">No se encontraron trabajos de laboratorio</p>
                                <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                                  {searchTerm ? 'Intenta con otra búsqueda' : 'Agrega tu primer servicio de laboratorio para comenzar'}
                                </p>
                              </td>
                            </tr>
                          ) : (
                            paginatedData.map((lab) => (
                              <tr key={lab.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                                <td className="px-3 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                                  {lab.codigo}
                                </td>
                                <td className="px-3 py-4 text-sm text-slate-900 dark:text-slate-100">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="block truncate min-w-0" title={lab.nombre}>
                                      {lab.nombre}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-3 py-4 text-sm text-slate-500 dark:text-slate-400">
                                  {lab.laboratorio_nombre || '-'}
                                </td>
                                <td className="px-3 py-4 text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                                  {formatCurrency(lab.precio || 0, lab.moneda || 'HNL')}
                                </td>
                                <td className="px-3 py-4 text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                                  {formatCurrency(Number(lab.costo_laboratorio) || 0, lab.moneda || 'HNL')}
                                </td>
                                <td className="px-3 py-4 text-sm text-slate-900 dark:text-slate-100">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium">{lab.veces_realizado || 0}</span>
                                    <span className="text-xs text-slate-500">veces</span>
                                    {(lab.veces_realizado || 0) > 0 && (
                                      <button
                                        onClick={() => openUsageModal(lab)}
                                        className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-1.5 rounded-lg border border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] hover:text-teal-700 dark:hover:text-teal-400 transition-colors text-sm"
                                        title="Ver uso del tratamiento"
                                      >
                                        <i className="fas fa-chart-line text-xs"></i>
                                        <span className="text-xs shrink-0 whitespace-nowrap">Ver uso</span>
                                      </button>
                                    )}
                                  </div>
                                </td>
                                <td className="px-3 py-4 whitespace-nowrap">
                                  <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                                    lab.activo
                                      ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                      : 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                                  }`}>
                                    {lab.activo ? 'Activo' : 'Inactivo'}
                                  </span>
                                </td>
                                <td className="px-3 py-4 whitespace-nowrap">
                                  <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                                    <button
                                      onClick={() => handleEditLaboratorio(lab)}
                                      className="px-2 py-1.5 rounded-lg text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm"
                                      title="Editar trabajo de lab"
                                      aria-label="Editar trabajo de lab"
                                    >
                                      <i className="fas fa-edit"></i>
                                    </button>
                                    <button
                                      onClick={() => handleDeleteLaboratorio(lab)}
                                      className="px-2 py-1.5 rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm"
                                      title="Eliminar trabajo de lab"
                                      aria-label="Eliminar trabajo de lab"
                                    >
                                      <div className="w-4 h-4 flex items-center justify-center">
                                        <AnimatedRubish />
                                      </div>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    )
                  ) : (
                    // Órdenes en Curso - Lab Work Tracking
                    <div className="overflow-x-auto">
                      <table className="min-w-full table-fixed divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                        <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03]">
                          <tr>
                            <th className="px-6 py-3 text-left w-40 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Paciente
                            </th>
                            <th className="px-6 py-3 text-left w-48 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Tratamiento / Trabajo
                            </th>
                            <th className="px-6 py-3 text-left w-40 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Laboratorio
                            </th>
                            <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Color / Guía
                            </th>
                            <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Fecha Envío
                            </th>
                            <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Entrega Estimada
                            </th>
                            <th className="px-6 py-3 text-left w-32 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Estado
                            </th>
                            <th className="px-6 py-3 text-right w-24 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              Acciones
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                          {loading ? (
                            <tr>
                              <td colSpan={8} className="px-6 py-12 text-center">
                                <div className="inline-flex items-center">
                                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                                  <span className="ml-2 text-slate-500">Cargando...</span>
                                </div>
                              </td>
                            </tr>
                          ) : laboratoriosOrders.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                                <i className="fas fa-inbox text-4xl mb-4"></i>
                                <p className="text-lg text-slate-900 dark:text-slate-100">No hay órdenes de laboratorio en curso</p>
                                <p className="text-sm mt-2 text-slate-500 dark:text-slate-400">
                                  Envía tu primer trabajo al laboratorio para comenzar a hacer seguimiento.
                                </p>
                              </td>
                            </tr>
                          ) : (
                            paginatedData.map((order) => (
                              <tr key={order.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100">
                                  {order.paciente_nombre || order.paciente_id || 'Sin paciente'}
                                </td>
                                <td className="px-6 py-4 text-sm text-slate-900 dark:text-slate-100 truncate">
                                  {order.nombre_trabajo}
                                </td>
                                <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                                  {order.laboratorio}
                                </td>
                                <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                                  {order.color_guia || '-'}
                                </td>
                                <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                                  {order.fecha_envio ? formatDateForDisplay(order.fecha_envio, { includeTime: false }) : '-'}
                                </td>
                                <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                                  {order.fecha_entrega_estimada ? formatDateForDisplay(order.fecha_entrega_estimada, { includeTime: false }) : '-'}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap">
                                  <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full border ${
                                    order.estado === 'Entregado'
                                      ? 'bg-emerald-500/10 text-emerald-700 border-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25'
                                      : order.estado === 'Listo para Prueba'
                                      ? 'bg-blue-500/10 text-blue-700 border-blue-600/20 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/25'
                                      : order.estado === 'En Laboratorio'
                                      ? 'bg-amber-500/10 text-amber-700 border-amber-600/20 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/25'
                                      : order.estado === 'Enviado'
                                      ? 'bg-indigo-500/10 text-indigo-700 border-indigo-600/20 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/25'
                                      : order.estado === 'Ajuste'
                                      ? 'bg-rose-500/10 text-rose-700 border-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25'
                                      : 'bg-slate-900/[0.04] text-slate-700 border-slate-900/10 dark:bg-white/[0.03] dark:text-slate-300 dark:border-white/10'
                                  }`}>
                                    {order.estado}
                                  </span>
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                  <button
                                    onClick={() => handleEditLaboratorioOrder(order)}
                                    className="px-2 py-1.5 rounded-lg text-teal-700 dark:text-teal-400 hover:bg-teal-500/10 dark:hover:bg-teal-500/20 transition-colors text-sm"
                                    title="Editar orden"
                                    aria-label="Editar orden"
                                  >
                                    <i className="fas fa-edit"></i>
                                  </button>
                                  <button
                                    onClick={() => handleDeleteLaboratorioOrder(order)}
                                    className="px-2 py-1.5 rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors text-sm"
                                    title="Eliminar orden"
                                    aria-label="Eliminar orden"
                                  >
                                    <div className="w-4 h-4 flex items-center justify-center">
                                      <AnimatedRubish />
                                    </div>
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>

          {/* Pagination and Records Counter */}
          {totalRecords > 0 && (
            <div className="mt-6 bg-white/70 dark:bg-slate-900/60 border border-slate-900/[0.08] dark:border-white/[0.06] rounded-2xl shadow-sm p-4">
              <div className="flex flex-col sm:flex-row items-center justify-between space-y-4 sm:space-y-0">
                {/* Records Counter */}
                <div className="text-sm text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-900 dark:text-slate-100">Total {activeTab === 'tratamientos' ? 'Tratamientos' : activeTab === 'promociones' ? 'Promociones' : activeTab === 'paquetes' ? 'Paquetes' : activeTab === 'insumos' ? 'Insumos' : 'Trabajos de Lab'}: {totalRecords}</span>
                  <span className="mx-2 text-slate-400 dark:text-slate-500">|</span>
                  <span className="text-slate-900 dark:text-slate-100">Mostrando: {startIndex + 1}-{Math.min(endIndex, totalRecords)} de {totalRecords}</span>
                </div>

                {/* Records Per Page Dropdown */}
                <div className="flex items-center space-x-2">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Registros por página:</label>
                  <div className="relative">
                    <select
                      value={recordsPerPagePref}
                      onChange={(e) => handleRecordsPerPageChange(Number(e.target.value))}
                      className="appearance-none bg-white/70 dark:bg-white/[0.05] border border-slate-900/15 dark:border-white/10 rounded-xl px-4 py-2 pr-8 text-sm font-medium text-slate-900 dark:text-slate-100 hover:border-teal-500/40 dark:hover:border-teal-400/30 focus:outline-none focus:ring-2 focus:ring-teal-500/60 cursor-pointer transition-colors duration-200"
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                      <option value={250}>250</option>
                      <option value={500}>500</option>
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-500 dark:text-slate-400">
                      <i className="fas fa-chevron-down text-xs"></i>
                    </div>
                  </div>
                </div>

                {/* Pagination Controls */}
                {totalPages > 1 && (
                  <div className="flex items-center space-x-1">
                    {/* Previous Button */}
                    <button
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage === 1}
                      className="px-3 py-1 text-sm border border-slate-900/15 dark:border-white/10 rounded-xl hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-1 focus:ring-teal-500/60 text-slate-600 dark:text-slate-400"
                    >
                      <i className="fas fa-chevron-left"></i>
                    </button>

                    {/* Page Numbers */}
                    {getPaginationNumbers().map((page, index) => (
                      <span key={index}>
                        {page === '...' ? (
                          <span className="px-3 py-1 text-sm text-slate-500 dark:text-slate-400">...</span>
                        ) : (
                          <button
                            onClick={() => handlePageChange(page as number)}
                            className={`px-3 py-1 text-sm border rounded-xl focus:outline-none focus:ring-1 focus:ring-teal-500/60 text-slate-600 dark:text-slate-400 ${
                              currentPage === page
                                ? 'bg-teal-500 text-white border-teal-500'
                                : 'border-slate-900/15 dark:border-white/10 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03]'
                            }`}
                          >
                            {page}
                          </button>
                        )}
                      </span>
                    ))}

                    {/* Next Button */}
                    <button
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      className="px-3 py-1 text-sm border border-slate-900/15 dark:border-white/10 rounded-xl hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-1 focus:ring-teal-500/60 text-slate-600 dark:text-slate-400"
                    >
                      <i className="fas fa-chevron-right"></i>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

      {/* Add/Edit Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true">
              <div className="absolute inset-0 bg-slate-900/35 dark:bg-slate-950/60 backdrop-blur-md"></div>
            </div>
            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>
            <div className="inline-block align-bottom bg-white/85 dark:bg-slate-900/75 backdrop-blur-2xl border border-slate-900/10 dark:border-white/10 rounded-2xl shadow-2xl text-left overflow-hidden transform transition-all sm:my-8 sm:align-middle sm:max-w-xl sm:w-full">
              <form onSubmit={handleSubmit}>
                <div className="bg-white/70 dark:bg-white/[0.05] px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg leading-6 font-medium text-slate-900 dark:text-slate-100">
                      {activeTab === 'tratamientos' 
                        ? (selectedTreatment ? 'Editar Tratamiento' : 'Nuevo Tratamiento')
                        : activeTab === 'promociones'
                        ? (selectedPromotion ? 'Editar Promoción' : 'Nueva Promoción')
                        : activeTab === 'paquetes'
                        ? (selectedPaquete ? 'Editar Paquete' : 'Nuevo Paquete')
                        : activeTab === 'insumos'
                        ? (selectedInsumo ? 'Editar Insumo' : 'Nuevo Insumo')
                        : (selectedLaboratorio ? 'Editar Trabajo de Lab' : 'Nuevo Trabajo de Lab')
                      }
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.05] transition-colors"
                      aria-label="Cerrar modal"
                    >
                      <i className="fas fa-times"></i>
                    </button>
                  </div>
                  <div className="space-y-4">
                    {activeTab !== 'laboratorios' && (
                    <div>
                      <label htmlFor="codigo" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Código <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          id="codigo"
                          required
                          readOnly={
                            (activeTab === 'tratamientos' && !selectedTreatment && treatmentFormData.especialidad !== '') ||
                            (activeTab === 'promociones' && !selectedPromotion) ||
                            (activeTab === 'paquetes' && !selectedPaquete)
                          }
                          className={`mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50 ${
                            (activeTab === 'tratamientos' && !selectedTreatment && treatmentFormData.especialidad !== '') ||
                            (activeTab === 'promociones' && !selectedPromotion) ||
                            (activeTab === 'paquetes' && !selectedPaquete)
                              ? 'bg-slate-900/[0.08] dark:bg-white/[0.03] opacity-60' : ''
                          }`}
                          value={
                            activeTab === 'tratamientos' ? (treatmentFormData.codigo || '') : 
                            activeTab === 'promociones' ? (promotionFormData.codigo || '') :
                            activeTab === 'paquetes' ? (paqueteFormData.codigo || '') :
                            activeTab === 'insumos' ? (insumoFormData.codigo || '') :
                            (laboratorioFormData.codigo || '')
                          }
                          onChange={(e) => {
                            if (activeTab === 'tratamientos') {
                              handleCodigoChange(e.target.value);
                            } else if (activeTab === 'promociones') {
                              handlePromotionCodigoChange(e.target.value);
                            } else if (activeTab === 'paquetes') {
                              setPaqueteFormData({ ...paqueteFormData, codigo: e.target.value });
                            } else if (activeTab === 'insumos') {
                              setInsumoFormData({ ...insumoFormData, codigo: e.target.value });
                            } else if (activeTab === 'laboratorios') {
                              setLaboratorioFormData({ ...laboratorioFormData, codigo: e.target.value });
                            }
                          }}
                          onFocus={() => {
                            if (activeTab === 'tratamientos' && treatmentFormData.codigo && treatmentFormData.codigo.length >= 2) {
                              setShowCodigoSuggestions(true);
                            } else if (activeTab === 'promociones' && promotionFormData.codigo && promotionFormData.codigo.length >= 2) {
                              setShowPromotionCodigoSuggestions(true);
                            }
                          }}
                          onBlur={() => {
                            setTimeout(() => setShowCodigoSuggestions(false), 200);
                            setTimeout(() => setShowPromotionCodigoSuggestions(false), 200);
                          }}
                          placeholder={
                            activeTab === 'tratamientos' && !selectedTreatment 
                              ? "Selecciona una especialidad para generar código" 
                              : activeTab === 'promociones'
                              ? "Escribe código de promoción o busca existente"
                              : activeTab === 'paquetes'
                              ? "Código generado automáticamente para nuevos paquetes"
                              : activeTab === 'insumos'
                              ? "Código del insumo"
                              : ""
                          }
                        />
                        {/* Autocomplete suggestions dropdown */}
                        {activeTab === 'tratamientos' && showCodigoSuggestions && codigoSuggestions.length > 0 && (
                          <div className="absolute z-10 w-full mt-1 bg-white/80 dark:bg-slate-900/80 border border-slate-900/15 dark:border-white/10 rounded-xl shadow-lg max-h-60 overflow-auto backdrop-blur">
                            {codigoSuggestions.map((suggestion, index) => {
                              const treatment = treatments.find(t => t.codigo === suggestion);
                              return (
                                <div
                                  key={index}
                                  className="px-3 py-2 cursor-pointer hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] dark:bg-slate-800 dark:text-white border-b border-slate-900/[0.06] dark:border-white/[0.04] last:border-b-0"
                                  onClick={() => handleCodigoSelect(suggestion)}
                                >
                                  <div className="font-medium">{suggestion}</div>
                                  {treatment && (
                                    <div className="text-sm text-gray-500 dark:text-gray-400">
                                      {treatment.nombre} - {treatment.especialidad}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {/* Promotion autocomplete suggestions dropdown */}
                        {activeTab === 'promociones' && showPromotionCodigoSuggestions && promotionCodigoSuggestions.length > 0 && (
                          <div className="absolute z-10 w-full mt-1 bg-white/80 dark:bg-slate-900/80 border border-slate-900/15 dark:border-white/10 rounded-xl shadow-lg max-h-60 overflow-auto backdrop-blur">
                            {promotionCodigoSuggestions.map((suggestion, index) => {
                              const promotion = promotions.find(p => p.codigo === suggestion);
                              return (
                                <div
                                  key={index}
                                  className="px-4 py-2 hover:bg-slate-900/[0.03] cursor-pointer text-sm text-slate-700 dark:text-slate-300 dark:hover:bg-white/[0.03]"
                                  onClick={() => handlePromotionCodigoSelect(suggestion)}
                                >
                                  <div className="font-medium">{suggestion}</div>
                                  {promotion && (
                                    <div className="text-xs text-gray-500">{promotion.nombre}</div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                    {activeTab !== 'laboratorios' && (
                    <div>
                      <label htmlFor="nombre" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Nombre <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        id="nombre"
                        required
                        className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                        value={
                            activeTab === 'tratamientos' ? (treatmentFormData.nombre || '') : 
                            activeTab === 'promociones' ? (promotionFormData.nombre || '') :
                            activeTab === 'paquetes' ? (paqueteFormData.nombre || '') :
                            activeTab === 'insumos' ? (insumoFormData.nombre || '') :
                            (laboratorioFormData.nombre || '')
                          }
                          onChange={(e) => {
                            if (activeTab === 'tratamientos') {
                              setTreatmentFormData({ ...treatmentFormData, nombre: e.target.value });
                            } else if (activeTab === 'promociones') {
                              setPromotionFormData({ ...promotionFormData, nombre: e.target.value });
                            } else if (activeTab === 'paquetes') {
                              setPaqueteFormData({ ...paqueteFormData, nombre: e.target.value });
                            } else if (activeTab === 'insumos') {
                              setInsumoFormData({ ...insumoFormData, nombre: e.target.value });
                            } else if (activeTab === 'laboratorios') {
                              setLaboratorioFormData({ ...laboratorioFormData, nombre: e.target.value });
                            }
                          }}
                      />
                      </div>
                  )}
                    {activeTab === 'tratamientos' ? (
                      <>
                        <div>
                          <label htmlFor="especialidad" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Especialidad <span className="text-red-500">*</span>
                          </label>
                          <select
                            id="especialidad"
                            required
                            className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                            value={treatmentFormData.especialidad || ''}
                            onChange={async (e) => await handleSpecialtyChange(e.target.value)}
                          >
                            <option value="">Selecciona una especialidad</option>
                            {specialties.map((specialty) => (
                              <option key={specialty} value={specialty}>
                                {specialty}
                              </option>
                            ))}
                          </select>
                          {!selectedTreatment && (
                            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                              El código se generará automáticamente al seleccionar una especialidad
                            </p>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="precio" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Precio <span className="text-red-500">*</span>
                            </label>
                            <div className="mt-1 relative rounded-md shadow-sm">
                              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <span className="text-gray-500 sm:text-sm">{getCurrencySymbol(treatmentFormData.moneda || 'HNL')}</span>
                              </div>
                              <CurrencyAmountInput
                                id="precio"
                                required
                                min={0}
                                className="pl-8 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                                value={treatmentFormData.precio ?? 0}
                                onValueChange={(value) => setTreatmentFormData({ ...treatmentFormData, precio: value ?? 0 })}
                              />
                              <style jsx>{`
                                input[type="number"]::-webkit-outer-spin-button,
                                input[type="number"]::-webkit-inner-spin-button {
                                  -webkit-appearance: none;
                                  margin: 0;
                                }
                                input[type="number"] {
                                  -moz-appearance: textfield;
                                }
                              `}</style>
                            </div>
                          </div>
                          <div>
                            <label htmlFor="moneda" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Moneda <span className="text-red-500">*</span>
                            </label>
                            <select
                              id="moneda"
                              required
                              className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                              value={treatmentFormData.moneda || 'HNL'}
                              onChange={(e) => setTreatmentFormData({ ...treatmentFormData, moneda: e.target.value as 'HNL' | 'USD' })}
                            >
                              {getAvailableCurrencies().map((currency) => (
                                <option key={currency.code} value={currency.code}>
                                  {currency.symbol} - {currency.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="default-specialist-split-value" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Honorarios de Especialista <span className="text-xs font-normal text-gray-400">(Opcional)</span>
                            </label>
                            {hasDefaultSplit ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setTreatmentFormData({
                                    ...treatmentFormData,
                                    default_specialist_split_mode: null,
                                    default_specialist_split_value: null
                                  })
                                }
                                className="text-xs font-medium text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400"
                              >
                                Limpiar
                              </button>
                            ) : null}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <div
                              role="group"
                              aria-label="Tipo de honorarios de especialista"
                              className="inline-flex shrink-0 rounded-xl border border-slate-900/15 dark:border-white/10 bg-white/50 dark:bg-white/[0.04] p-0.5"
                            >
                              <button
                                type="button"
                                aria-pressed={splitMode === 'percentage'}
                                onClick={() =>
                                  setTreatmentFormData({
                                    ...treatmentFormData,
                                    default_specialist_split_mode: 'percentage',
                                    default_specialist_split_value: null
                                  })
                                }
                                className={`h-10 px-3 rounded-l-xl text-sm font-medium transition-colors ${
                                  splitMode === 'percentage'
                                    ? 'bg-teal-500/20 text-teal-700 border-teal-500/40 dark:bg-teal-400/20 dark:text-teal-300 dark:border-teal-400/30'
                                    : 'bg-white/50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-400 border-slate-900/10 dark:border-white/10'
                                }`}
                              >
                                %
                              </button>
                              <button
                                type="button"
                                aria-pressed={splitMode === 'fixed_amount'}
                                onClick={() =>
                                  setTreatmentFormData({
                                    ...treatmentFormData,
                                    default_specialist_split_mode: 'fixed_amount',
                                    default_specialist_split_value: null
                                  })
                                }
                                className={`h-10 px-3 rounded-r-xl text-sm font-medium transition-colors ${
                                  splitMode === 'fixed_amount'
                                    ? 'bg-teal-500/20 text-teal-700 border-teal-500/40 dark:bg-teal-400/20 dark:text-teal-300 dark:border-teal-400/30'
                                    : 'bg-white/50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-400 border-slate-900/10 dark:border-white/10'
                                }`}
                              >
                                L
                              </button>
                            </div>
                            <div className="relative flex-1 rounded-xl">
                              {splitMode === 'fixed_amount' ? (
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                  <span className="text-slate-500 sm:text-sm">{getCurrencySymbol(treatmentFormData.moneda || 'HNL')}</span>
                                </div>
                              ) : null}
                              <CurrencyAmountInput
                                id="default-specialist-split-value"
                                min={0}
                                max={splitMode === 'percentage' ? 100 : (treatmentFormData.precio || 0)}
                                value={splitValue}
                                onValueChange={(value) =>
                                  setTreatmentFormData({ ...treatmentFormData, default_specialist_split_value: value })
                                }
                                placeholder="Opcional"
                                className={`block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50 ${splitMode === 'fixed_amount' ? 'pl-8' : ''}`}
                              />
                            </div>
                          </div>
                          {hasDefaultSplit ? (
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                              Especialista: {formatCurrency(splitPreview.specialistAmount, treatmentFormData.moneda || 'HNL')} · Clínica: {formatCurrency(splitPreview.clinicAmount, treatmentFormData.moneda || 'HNL')}
                            </p>
                          ) : (
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                              Si se define, el modal de pago la usará como regla fija del tratamiento.
                            </p>
                          )}
                        </div>
                        <div>
                          <label htmlFor="notas" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Notas
                          </label>
                          <textarea
                            id="notas"
                            rows={3}
                            className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                            value={treatmentFormData.notas || ''}
                            onChange={(e) => setTreatmentFormData({ ...treatmentFormData, notas: e.target.value })}
                            placeholder="Notas adicionales sobre el tratamiento..."
                          />
                          <p className="mt-1 text-xs text-gray-500">Notas internas sobre el tratamiento, similares a comentarios en odontograma</p>
                        </div>
                        <div>
                          <label htmlFor="veces_realizado" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Veces Realizado <span className="text-gray-400 text-xs">(Contador)</span>
                          </label>
                          <input
                            type="number"
                            id="veces_realizado"
                            min="0"
                            className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50 bg-slate-900/[0.08] dark:bg-white/[0.03] opacity-60"
                            value={treatmentFormData.veces_realizado || 0}
                            readOnly
                          />
                          <p className="mt-1 text-xs text-gray-500">Se incrementa automáticamente cuando se realiza el tratamiento</p>
                        </div>
                      </>
                    ) : activeTab === 'paquetes' ? (
                      <>
                        <div>
                          <label htmlFor="descripcion" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Descripción
                          </label>
                          <textarea
                            id="descripcion"
                            rows={3}
                            className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                            value={paqueteFormData.descripcion || ''}
                            onChange={(e) => setPaqueteFormData({ ...paqueteFormData, descripcion: e.target.value })}
                            placeholder="Describe los tratamientos incluidos en el paquete..."
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="precio_total" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Precio Paquete <span className="text-red-500">*</span>
                            </label>
                            <div className="mt-1 relative rounded-md shadow-sm">
                              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <span className="text-gray-500 sm:text-sm">{getCurrencySymbol(paqueteFormData.moneda || 'HNL')}</span>
                              </div>
                              <input
                                type="number"
                                id="precio_total"
                                required
                                min="0"
                                step="0.01"
                                className="pl-8 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                                value={paqueteFormData.precio_total || 0}
                                onChange={(e) => setPaqueteFormData({ ...paqueteFormData, precio_total: parseFloat(e.target.value) || 0 })}
                              />
                            </div>
                          </div>
                          <div>
                            <label htmlFor="max_pacientes" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Máx. Pacientes <span className="text-red-500">*</span>
                            </label>
                            <div className="mt-1 relative rounded-md shadow-sm">
                              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <i className="fas fa-users text-blue-500"></i>
                              </div>
                              <input
                                type="number"
                                id="max_pacientes"
                                required
                                min="1"
                                max="100"
                                className="pl-8 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                                value={paqueteFormData.max_pacientes || 1}
                                onChange={(e) => setPaqueteFormData({ ...paqueteFormData, max_pacientes: parseInt(e.target.value) || 1 })}
                              />
                            </div>
                            <p className="mt-1 text-xs text-gray-500">Número máximo de pacientes que pueden beneficiarse del paquete</p>
                          </div>
                        </div>
                      </>
                    ) : activeTab === 'insumos' ? (
                      <>
                        <div>
                          <label htmlFor="descripcion" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Descripción
                          </label>
                          <textarea
                            id="descripcion"
                            rows={3}
                            className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                            value={insumoFormData.descripcion || ''}
                            onChange={(e) => setInsumoFormData({ ...insumoFormData, descripcion: e.target.value })}
                            placeholder="Describe el insumo..."
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="precio" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Precio <span className="text-red-500">*</span>
                            </label>
                            <div className="mt-1 relative rounded-md shadow-sm">
                              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <span className="text-gray-500 sm:text-sm">{getCurrencySymbol((insumoFormData.moneda || 'HNL') as Currency)}</span>
                              </div>
                              <input
                                type="number"
                                id="precio"
                                required
                                min="0"
                                step="0.01"
                                className="pl-8 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                                value={insumoFormData.precio || 0}
                                onChange={(e) => setInsumoFormData({ ...insumoFormData, precio: parseFloat(e.target.value) || 0 })}
                                style={{ MozAppearance: "textfield", appearance: "textfield" }}
                              />
                              <style jsx>{`
                                input[type="number"]::-webkit-outer-spin-button,
                                input[type="number"]::-webkit-inner-spin-button {
                                  -webkit-appearance: none;
                                  margin: 0;
                                }
                                input[type="number"] {
                                  -moz-appearance: textfield;
                                }
                              `}</style>
                            </div>
                          </div>
                          <div>
                            <label htmlFor="moneda" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Moneda <span className="text-red-500">*</span>
                            </label>
                            <select
                              id="moneda"
                              required
                              className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                              value={insumoFormData.moneda || 'HNL'}
                              onChange={(e) => setInsumoFormData({ ...insumoFormData, moneda: e.target.value as 'HNL' | 'USD' })}
                            >
                              {getAvailableCurrencies().map((currency) => (
                                <option key={currency.code} value={currency.code}>
                                  {currency.symbol} - {currency.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </>
                    ) : activeTab === 'laboratorios' ? (
                      <>
                        <div className="grid grid-cols-[120px_1fr] gap-4">
                          <div>
                            <label htmlFor="laboratorio-codigo" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Código <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              id="laboratorio-codigo"
                              required
                              className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                              value={laboratorioFormData.codigo || ''}
                              onChange={(e) => setLaboratorioFormData({ ...laboratorioFormData, codigo: e.target.value })}
                              placeholder="RO01..."
                            />
                          </div>
                          <div>
                            <label htmlFor="laboratorio-nombre" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Nombre <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              id="laboratorio-nombre"
                              required
                              className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                              value={laboratorioFormData.nombre || ''}
                              onChange={(e) => setLaboratorioFormData({ ...laboratorioFormData, nombre: e.target.value })}
                              placeholder="Corona de porcelana..."
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="laboratorio-precio" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Precio Paciente <span className="text-red-500">*</span>
                            </label>
                            <div className="mt-1 relative rounded-md border border-slate-900/15 dark:border-white/10">
                              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <span className="text-slate-500 sm:text-sm">{getCurrencySymbol((laboratorioFormData.moneda || 'HNL') as Currency)}</span>
                              </div>
                              <input
                                type="number"
                                id="laboratorio-precio"
                                required
                                min="0"
                                step="0.01"
                                className="pl-8 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                                value={laboratorioFormData.precio || 0}
                                onChange={(e) => setLaboratorioFormData({ ...laboratorioFormData, precio: parseFloat(e.target.value) || 0 })}
                                style={{ MozAppearance: "textfield", appearance: "textfield" }}
                              />
                              <style jsx>{`
                                input[type="number"]::-webkit-outer-spin-button,
                                input[type="number"]::-webkit-inner-spin-button {
                                  -webkit-appearance: none;
                                  margin: 0;
                                }
                                input[type="number"] {
                                  -moz-appearance: textfield;
                                }
                              `}</style>
                            </div>
                          </div>
                          <div>
                            <label htmlFor="laboratorio-moneda" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Moneda <span className="text-red-500">*</span>
                            </label>
                            <select
                              id="laboratorio-moneda"
                              required
                              className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                              value={laboratorioFormData.moneda || 'HNL'}
                              onChange={(e) => setLaboratorioFormData({ ...laboratorioFormData, moneda: e.target.value as 'HNL' | 'USD' })}
                            >
                              {getAvailableCurrencies().map((currency) => (
                                <option key={currency.code} value={currency.code}>
                                  {currency.symbol} - {currency.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="laboratorio-costo" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Costo Lab <span className="text-red-500">*</span>
                            </label>
                            <div className="mt-1 relative rounded-md border border-slate-900/15 dark:border-white/10">
                              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <span className="text-slate-500 sm:text-sm">{getCurrencySymbol((laboratorioFormData.moneda || 'HNL') as Currency)}</span>
                              </div>
                              <input
                                type="number"
                                id="laboratorio-costo"
                                required
                                min="0"
                                step="0.01"
                                className="pl-8 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                                value={laboratorioFormData.costo_laboratorio || 0}
                                onChange={(e) => setLaboratorioFormData({ ...laboratorioFormData, costo_laboratorio: parseFloat(e.target.value) || 0 })}
                                style={{ MozAppearance: "textfield", appearance: "textfield" }}
                              />
                              <style jsx>{`
                                input[type="number"]::-webkit-outer-spin-button,
                                input[type="number"]::-webkit-inner-spin-button {
                                  -webkit-appearance: none;
                                  margin: 0;
                                }
                                input[type="number"] {
                                  -moz-appearance: textfield;
                                }
                              `}</style>
                            </div>
                          </div>
                          <div>
                            <label htmlFor="laboratorio-nombre-ext" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Laboratorio <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              id="laboratorio-nombre-ext"
                              required
                              className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                              value={laboratorioFormData.laboratorio_nombre || ''}
                              onChange={(e) => setLaboratorioFormData({ ...laboratorioFormData, laboratorio_nombre: e.target.value })}
                              placeholder="Nombre del laboratorio externo..."
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="laboratorio-margen" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Margen / Porción Clínica
                            </label>
                            <div className="mt-1 block text-sm text-slate-900 dark:text-slate-100 font-medium">
                              {formatCurrency(laboratorioFormData.precio - laboratorioFormData.costo_laboratorio, (laboratorioFormData.moneda || 'HNL') as Currency)}
                            </div>
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                              Precio paciente menos costo de laboratorio.
                            </p>
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="laboratorio-split-value" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                              Honorarios de Especialista <span className="text-xs font-normal text-gray-400">(Opcional)</span>
                            </label>
                            {labHasDefaultSplit ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLaboratorioFormData({
                                    ...laboratorioFormData,
                                    default_specialist_split_mode: null,
                                    default_specialist_split_value: null
                                  })
                                }
                                className="text-xs font-medium text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400"
                              >
                                Limpiar
                              </button>
                            ) : null}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <div
                              role="group"
                              aria-label="Tipo de honorarios de especialista"
                              className="inline-flex shrink-0 rounded-xl border border-slate-900/15 dark:border-white/10 bg-white/50 dark:bg-white/[0.04] p-0.5"
                            >
                              <button
                                type="button"
                                aria-pressed={labSplitMode === 'percentage'}
                                onClick={() =>
                                  setLaboratorioFormData({
                                    ...laboratorioFormData,
                                    default_specialist_split_mode: 'percentage',
                                    default_specialist_split_value: null
                                  })
                                }
                                className={`h-10 px-3 rounded-l-xl text-sm font-medium transition-colors ${
                                  labSplitMode === 'percentage'
                                    ? 'bg-teal-500/20 text-teal-700 border-teal-500/40 dark:bg-teal-400/20 dark:text-teal-300 dark:border-teal-400/30'
                                    : 'bg-white/50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-400 border-slate-900/10 dark:border-white/10'
                                }`}
                              >
                                %
                              </button>
                              <button
                                type="button"
                                aria-pressed={labSplitMode === 'fixed_amount'}
                                onClick={() =>
                                  setLaboratorioFormData({
                                    ...laboratorioFormData,
                                    default_specialist_split_mode: 'fixed_amount',
                                    default_specialist_split_value: null
                                  })
                                }
                                className={`h-10 px-3 rounded-r-xl text-sm font-medium transition-colors ${
                                  labSplitMode === 'fixed_amount'
                                    ? 'bg-teal-500/20 text-teal-700 border-teal-500/40 dark:bg-teal-400/20 dark:text-teal-300 dark:border-teal-400/30'
                                    : 'bg-white/50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-400 border-slate-900/10 dark:border-white/10'
                                }`}
                              >
                                L
                              </button>
                            </div>
                            <div className="relative flex-1 rounded-xl">
                              {labSplitMode === 'fixed_amount' ? (
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                  <span className="text-slate-500 sm:text-sm">{getCurrencySymbol((laboratorioFormData.moneda || 'HNL') as Currency)}</span>
                                </div>
                              ) : null}
                              <CurrencyAmountInput
                                id="laboratorio-split-value"
                                min={0}
                                max={labSplitMode === 'percentage' ? 100 : labBase}
                                value={labSplitValue}
                                onValueChange={(value) =>
                                  setLaboratorioFormData({ ...laboratorioFormData, default_specialist_split_value: value })
                                }
                                placeholder="Opcional"
                                className={`block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50 ${labSplitMode === 'fixed_amount' ? 'pl-8' : ''}`}
                              />
                            </div>
                          </div>
                          {labHasDefaultSplit ? (
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                              Especialista: {formatCurrency(labSplitPreview.specialistAmount, (laboratorioFormData.moneda || 'HNL') as Currency)} · Clínica: {formatCurrency(labSplitPreview.clinicAmount, (laboratorioFormData.moneda || 'HNL') as Currency)}
                            </p>
                          ) : (
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                              Si se define, el modal de pago lo usará como regla fija del trabajo.
                            </p>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="descuento" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Descuento (%)
                          </label>
                          <div className="mt-1 relative rounded-md shadow-sm">
                            <input
                              type="number"
                              id="descuento"
                              min="0"
                              max="100"
                              className="block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50 bg-slate-900/[0.08] dark:bg-white/[0.03] opacity-60"
                              value={promotionFormData.descuento || 0}
                              readOnly
                            />
                            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                              <span className="text-gray-500 sm:text-sm">%</span>
                            </div>
                          </div>
                          <p className="mt-1 text-xs text-gray-500">Calculado automáticamente</p>
                        </div>
                        <div>
                          <label htmlFor="precio_original" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Precio Original <span className="text-red-500">*</span>
                          </label>
                          <div className="mt-1 relative rounded-md shadow-sm">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <span className="text-gray-500 sm:text-sm">{getCurrencySymbol(promotionFormData.moneda || 'HNL')}</span>
                            </div>
                            <input
                              type="number"
                              id="precio_original"
                              required
                              min="0"
                              step="0.01"
                              className="pl-8 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                              value={promotionFormData.precio_original || 0}
                              onChange={(e) => {
  const newPrecioOriginal = parseFloat(e.target.value) || 0;
  const newPromotionFormData = { ...promotionFormData, precio_original: newPrecioOriginal };
  
  // Calculate discount automatically if both prices are available
  if (newPrecioOriginal > 0 && promotionFormData.precio_promocional > 0) {
    const descuento = Math.round(((newPrecioOriginal - promotionFormData.precio_promocional) / newPrecioOriginal) * 100);
    newPromotionFormData.descuento = Math.max(0, Math.min(100, descuento));
  }
  
  setPromotionFormData(newPromotionFormData);
}}
                              style={{ MozAppearance: "textfield", appearance: "textfield" }}
                            />
                            <style jsx>{`
                              input[type="number"]::-webkit-outer-spin-button,
                              input[type="number"]::-webkit-inner-spin-button {
                                -webkit-appearance: none;
                                margin: 0;
                              }
                              input[type="number"] {
                                -moz-appearance: textfield;
                              }
                            `}</style>
                          </div>
                        </div>
                        <div>
                          <label htmlFor="precio_promocional" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Precio Promocional <span className="text-red-500">*</span>
                          </label>
                          <div className="mt-1 relative rounded-md shadow-sm">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <span className="text-gray-500 sm:text-sm">{getCurrencySymbol(promotionFormData.moneda || 'HNL')}</span>
                            </div>
                            <input
                              type="number"
                              id="precio_promocional"
                              required
                              min="0"
                              step="0.01"
                              className="pl-8 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                              value={promotionFormData.precio_promocional || 0}
                              onChange={(e) => {
  const newPrecioPromocional = parseFloat(e.target.value) || 0;
  const newPromotionFormData = { ...promotionFormData, precio_promocional: newPrecioPromocional };
  
  // Calculate discount automatically if both prices are available
  if (promotionFormData.precio_original > 0 && newPrecioPromocional > 0) {
    const descuento = Math.round(((promotionFormData.precio_original - newPrecioPromocional) / promotionFormData.precio_original) * 100);
    newPromotionFormData.descuento = Math.max(0, Math.min(100, descuento));
  }
  
  setPromotionFormData(newPromotionFormData);
}}
                              style={{ MozAppearance: "textfield", appearance: "textfield" }}
                            />
                            <style jsx>{`
                              input[type="number"]::-webkit-outer-spin-button,
                              input[type="number"]::-webkit-inner-spin-button {
                                -webkit-appearance: none;
                                margin: 0;
                              }
                              input[type="number"] {
                                -moz-appearance: textfield;
                              }
                            `}</style>
                          </div>
                        </div>
                        <div>
                          <label htmlFor="moneda_promocion" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Moneda <span className="text-red-500">*</span>
                          </label>
                          <select
                            id="moneda_promocion"
                            required
                            className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                            value={promotionFormData.moneda || 'HNL'}
                            onChange={(e) => setPromotionFormData({ ...promotionFormData, moneda: e.target.value as 'HNL' | 'USD' })}
                          >
                            {getAvailableCurrencies().map((currency) => (
                              <option key={currency.code} value={currency.code}>
                                {currency.symbol} - {currency.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="fecha_inicio" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Fecha Inicio
                          </label>
                          <input
                            type="date"
                            id="fecha_inicio"
                            className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                            value={promotionFormData.fecha_inicio || ''}
                            onChange={(e) => setPromotionFormData({ ...promotionFormData, fecha_inicio: e.target.value })}
                            style={{
                              colorScheme: resolvedTheme,
                            }}
                          />
                        </div>
                        <div>
                          <label htmlFor="fecha_fin" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Fecha Fin
                          </label>
                          <input
                            type="date"
                            id="fecha_fin"
                            className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50"
                            value={promotionFormData.fecha_fin || ''}
                            onChange={(e) => setPromotionFormData({ ...promotionFormData, fecha_fin: e.target.value })}
                            style={{
                              colorScheme: resolvedTheme,
                            }}
                          />
                        </div>
                        <div>
                          <label htmlFor="veces_realizado" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Veces Realizado <span className="text-gray-400 text-xs">(Contador)</span>
                          </label>
                          <input
                            type="number"
                            id="veces_realizado"
                            min="0"
                            className="mt-1 block w-full border border-slate-900/15 dark:border-white/10 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm bg-white/70 dark:bg-white/[0.05] text-slate-900 dark:text-slate-100 focus:border-teal-500/60 dark:focus:border-teal-400/50 bg-slate-900/[0.08] dark:bg-white/[0.03] opacity-60"
                            value={promotionFormData.veces_realizado || 0}
                            readOnly
                          />
                          <p className="mt-1 text-xs text-gray-500">Se incrementa automáticamente cuando se usa la promoción</p>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={
                          activeTab === 'tratamientos' ? treatmentFormData.activo :
                          activeTab === 'promociones' ? promotionFormData.activo :
                          activeTab === 'paquetes' ? paqueteFormData.activo :
                          activeTab === 'insumos' ? insumoFormData.activo :
                          laboratorioFormData.activo
                        }
                        aria-label="Activo"
                        onClick={() => {
                          if (activeTab === 'tratamientos') {
                            setTreatmentFormData({ ...treatmentFormData, activo: !treatmentFormData.activo });
                          } else if (activeTab === 'promociones') {
                            setPromotionFormData({ ...promotionFormData, activo: !promotionFormData.activo });
                          } else if (activeTab === 'paquetes') {
                            setPaqueteFormData({ ...paqueteFormData, activo: !paqueteFormData.activo });
                          } else if (activeTab === 'insumos') {
                            setInsumoFormData({ ...insumoFormData, activo: !insumoFormData.activo });
                          } else if (activeTab === 'laboratorios') {
                            setLaboratorioFormData({ ...laboratorioFormData, activo: !laboratorioFormData.activo });
                          }
                        }}
                        className={`relative inline-block w-10 h-5 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 dark:focus:ring-teal-400/40 ${
                          activeTab === 'tratamientos' ? treatmentFormData.activo :
                          activeTab === 'promociones' ? promotionFormData.activo :
                          activeTab === 'paquetes' ? paqueteFormData.activo :
                          activeTab === 'insumos' ? insumoFormData.activo :
                          laboratorioFormData.activo
                            ? 'bg-teal-600 dark:bg-teal-500'
                            : 'bg-slate-900/[0.04] dark:bg-white/[0.03] border border-slate-900/15 dark:border-white/10'
                        }`}
                      >
                        <span
                          className={`block w-3 h-3 rounded-full bg-white shadow-md transform transition-transform duration-200 ${
                            activeTab === 'tratamientos' ? treatmentFormData.activo :
                            activeTab === 'promociones' ? promotionFormData.activo :
                            activeTab === 'paquetes' ? paqueteFormData.activo :
                            activeTab === 'insumos' ? insumoFormData.activo :
                            laboratorioFormData.activo
                              ? 'translate-x-5'
                              : 'translate-x-1'
                          }`}
                        />
                      </button>
                      <label htmlFor="activo" className="block text-sm font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        Activo
                      </label>
                    </div>
                  </div>
                </div>
                <div className="bg-white/70 dark:bg-white/[0.04] px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full inline-flex justify-center rounded-xl border border-teal-500/40 px-4 py-2 bg-teal-600/90 text-white dark:text-teal-200 hover:bg-teal-600 dark:hover:bg-teal-500/35 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-500/40 sm:ml-3 sm:w-auto sm:text-sm disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                        Guardando...
                      </>
                    ) : (
                      'Guardar'
                    )}
                  </button>
                  <button
                    type="button"
                    className="mt-3 w-full inline-flex justify-center rounded-xl border border-slate-900/10 dark:border-white/10 px-4 py-2 bg-slate-900/5 hover:bg-slate-900/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-base font-medium text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-500/40 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
                    onClick={() => setShowAddModal(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (selectedTreatment || selectedPromotion || selectedPaquete || selectedInsumo) && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true">
              <div className="absolute inset-0 bg-slate-900/35 dark:bg-slate-950/60 backdrop-blur-md"></div>
            </div>
            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>
            <div className="inline-block align-bottom bg-white/85 dark:bg-slate-900/75 backdrop-blur-2xl border border-slate-900/10 dark:border-white/10 rounded-2xl shadow-2xl text-left overflow-hidden transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full">
              <div className="bg-white/60 dark:bg-white/[0.04] px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                <div className="sm:flex sm:items-start">
<div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full border bg-rose-500/10 text-rose-600 border-rose-500/20 sm:mx-0 sm:h-10 sm:w-10">
  <i className="fas fa-exclamation-triangle"></i>
</div>
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                    <h3 className="text-lg leading-6 font-medium text-slate-900 dark:text-slate-100">
                      {activeTab === 'tratamientos' ? 'Eliminar Tratamiento' : activeTab === 'promociones' ? 'Eliminar Promoción' : activeTab === 'paquetes' ? 'Eliminar Paquete' : activeTab === 'insumos' ? 'Eliminar Insumo' : 'Eliminar Trabajo de Lab'}
                    </h3>
                    <div className="mt-2">
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        ¿Está seguro de que desea eliminar {activeTab === 'tratamientos' 
                          ? `el tratamiento "${selectedTreatment?.nombre}"` 
                          : activeTab === 'promociones'
                          ? `la promoción "${selectedPromotion?.nombre}"`
                          : activeTab === 'paquetes'
                          ? `el paquete "${selectedPaquete?.nombre}"`
                          : activeTab === 'insumos'
                          ? `el insumo "${selectedInsumo?.nombre}"`
                          : `el trabajo de lab "${selectedLaboratorio?.nombre}"`
                        }? Esta acción no se puede deshacer.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="bg-slate-900/[0.02] dark:bg-white/[0.02] px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                <button
                  type="button"
                  className="w-full inline-flex justify-center rounded-xl border border-rose-500/30 dark:border-rose-400/30 px-4 py-2 bg-rose-600 text-base font-medium text-white hover:bg-rose-500 dark:bg-rose-500/85 dark:hover:bg-rose-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-rose-500/30 sm:ml-3 sm:w-auto sm:text-sm transition-colors"
                  onClick={confirmDelete}
                >
                  Eliminar
                </button>
                <button
                  type="button"
                  className="mt-3 w-full inline-flex justify-center rounded-md border border-slate-900/15 dark:border-white/10 shadow-sm px-4 py-2 bg-white/70 dark:bg-white/[0.05] text-base font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
                  onClick={() => setShowDeleteModal(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Treatment Usage Modal */}
      {showUsageModal && selectedTreatmentUsage && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen p-4">
            <div className="fixed inset-0 bg-slate-900/35 dark:bg-slate-950/60 backdrop-blur-md" onClick={() => setShowUsageModal(false)}></div>
            <div className="bg-white/85 dark:bg-slate-900/75 backdrop-blur-2xl border border-slate-900/10 dark:border-white/10 rounded-2xl shadow-2xl max-w-4xl w-full p-6 relative z-10">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-medium">
                  <i className="fas fa-chart-line mr-2 text-teal-600 dark:text-teal-400"></i>
                  {selectedTreatmentUsage.nombre} - {selectedTreatmentUsage.veces_realizado} usos
                </h3>
                <button onClick={() => setShowUsageModal(false)} className="text-slate-400 hover:text-slate-500">
                  <i className="fas fa-times"></i>
                </button>
              </div>

              {loadingUsageData ? (
                <LoadingAnimation />
              ) : treatmentUsageData.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-2">Paciente</th>
                        <th className="text-left p-2">Identificación</th>
                        <th className="text-left p-2">Teléfono</th>
                        <th className="text-left p-2">Precio Tratamiento</th>
                        <th className="text-left p-2">Monto Pagado</th>
                        <th className="text-left p-2">Fecha</th>
                      </tr>
                    </thead>
                    <tbody>
                      {treatmentUsageData.map((usage, i) => (
                        <tr key={i} className="border-b">
                          <td className="p-2">{usage.patientName}</td>
                          <td className="p-2">{usage.identificacion}</td>
                          <td className="p-2">
                            {usage.phone && (
                              <a href={createWhatsAppUrl(usage.phone, usage.countryCode)} target="_blank" className="text-teal-600 dark:text-teal-400">
                                <div className="w-4 h-4 inline-flex items-center justify-center mr-1">
                                  <AnimatedWhatsApp />
                                </div>{formatPhoneDisplay(usage.phone, usage.countryCode)}
                              </a>
                            )}
                          </td>
                          <td className="p-2">{formatCurrency(usage.treatmentAmount, usage.treatmentCurrency)}</td>
                          <td className="p-2">{formatCurrency(usage.amountPaid, usage.currency)}</td>
                          <td className="p-2">{formatDateForDisplay(usage.date, { includeTime: false })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-center text-slate-500">No hay registros de uso</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}