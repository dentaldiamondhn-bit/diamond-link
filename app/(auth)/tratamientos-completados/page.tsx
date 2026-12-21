'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ClipboardCheck,
  Coins,
  HandCoins,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import { formatCurrency, Currency } from '../../../utils/currencyUtils';
import { SimpleTimezoneFix } from '@/services/simpleTimezoneFix';
import { getRecordCategoryInfoSync } from '../../../utils/recordCategoryUtils';
import { PaymentService } from '../../../services/paymentService';
import { PatientCreditService } from '../../../services/patientCreditService';
import { currencyConversionService } from '../../../services/currencyConversionService';
import type { CompletedTreatment } from '../../../services/completedTreatmentService';
import type { Payment, PaymentSummary } from '../../../services/paymentService';
import type { PatientCredit } from '../../../services/patientCreditService';
import LoadingAnimation from '../../../components/LoadingAnimation';
import { useHistoricalMode } from '@/contexts/HistoricalModeContext';
import HistoricalBadge from '../../../components/HistoricalBadge';
import HistoricalBanner from '../../../components/HistoricalBanner';
import { usePagePreferences } from '@/hooks/useUserPreferences';
import { useTheme } from '@/contexts/ThemeContext';
import { supabase } from '@/lib/supabase';
import TreatmentCard from '../../../components/tratamientos-completados/TreatmentCard';
import TreatmentFiltersBar from '../../../components/tratamientos-completados/TreatmentFiltersBar';
import TreatmentTable from '../../../components/tratamientos-completados/TreatmentTable';
import TreatmentPagination from '../../../components/tratamientos-completados/TreatmentPagination';
import PaymentManagementModal from '../../../components/tratamientos-completados/PaymentManagementModal';
import AdvancePaymentModal from '../../../components/tratamientos-completados/AdvancePaymentModal';
import DeletePaymentModal from '../../../components/tratamientos-completados/DeletePaymentModal';
import DeleteTreatmentModal from '../../../components/tratamientos-completados/DeleteTreatmentModal';
import ConfirmationModal from '../../../components/tratamientos-completados/ConfirmationModal';
import CreditConfirmDetail from '../../../components/tratamientos-completados/CreditConfirmDetail';
import { BTN_PRIMARY, BTN_SECONDARY, GLASS_PANEL } from '../../../components/tratamientos-completados/glassTheme';
import { cn } from '@/lib/utils';
import {
  isValidDateRange,
  normalizeDoctorName,
  type DoctorFilterOption,
} from '../../../src/lib/treatments/completedTreatmentFilters';
import { normalizeDoctorNameForMatch } from '../../../src/lib/reports/doctorPerformance';
import type { CompletedTreatmentPaymentStatus } from '../../../src/lib/treatments/completedTreatmentPagination';
import { buildNewTreatmentUrl } from '../../../src/lib/treatments/completedTreatmentNavigation';
import {
  type FeeSplitComputationRow,
  type FeeSplitPayoutSavePayload,
} from '../../../src/lib/feeSplitPayout';

type PaymentFeedback = {
  type: 'success' | 'error' | 'info';
  title: string;
  message: string;
};

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; details?: unknown; hint?: unknown };
    if (typeof record.message === 'string' && record.message.trim()) return record.message;
    if (typeof record.details === 'string' && record.details.trim()) return record.details;
    if (typeof record.hint === 'string' && record.hint.trim()) return record.hint;
  }
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
};

function TratamientosCompletadosPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { bypassHistoricalMode, loadPatientSettings, savePatientSettings } = useHistoricalMode();
  const [completedTreatments, setCompletedTreatments] = useState<any[]>([]);
  // Advance payments with remaining credit balance
  const [advancePayments, setAdvancePayments] = useState<{
    payment: Payment;
    remaining: number;
  }[]>([]);
  // Total positive balance (all available credits)
  const [totalPositiveBalance, setTotalPositiveBalance] = useState<Record<Currency, number>>({ HNL: 0, USD: 0 });
  const [loading, setLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [serverTotalCount, setServerTotalCount] = useState(0);
  const [serverTotalPages, setServerTotalPages] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [apiDoctorOptions, setApiDoctorOptions] = useState<DoctorFilterOption[]>([]);
  const [patientBypassStatus, setPatientBypassStatus] = useState<Record<string, boolean>>({});
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [currentPatient, setCurrentPatient] = useState<string | null>(null);
  const [recordCategoryInfo, setRecordCategoryInfo] = useState<any>(null);
  
  // Use page preferences for tratamientos-completados page
  const { preferences: pagePrefs, updatePreferences: updatePagePrefs, loading: prefsLoading } = usePagePreferences('tratamientos-completados');
  const { resolvedTheme } = useTheme();
  
  // Initialize state from preferences or defaults
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(pagePrefs?.viewMode || 'grid');
  const [recordsPerPagePref, setRecordsPerPagePref] = useState(pagePrefs?.recordsPerPage || 25);
  const [sortBy, setSortBy] = useState<'paciente' | 'fecha' | 'doctor' | 'total' | 'estado' | 'tratamientos'>(pagePrefs?.sortBy || 'fecha');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(pagePrefs?.sortOrder || 'desc');
  const [doctorFilter, setDoctorFilter] = useState<string>(pagePrefs?.doctorFilter || '');
  const [doctorFilterLabel, setDoctorFilterLabel] = useState<string>(pagePrefs?.doctorFilterLabel || '');
  const [paymentStatus, setPaymentStatus] = useState<CompletedTreatmentPaymentStatus | ''>(
    pagePrefs?.paymentStatus || '',
  );
  const [dateFrom, setDateFrom] = useState<string>(pagePrefs?.dateFrom || '');
  const [dateTo, setDateTo] = useState<string>(pagePrefs?.dateTo || '');
  
  // Payment management state
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedTreatment, setSelectedTreatment] = useState<any>(null);
  const [paymentSummary, setPaymentSummary] = useState<PaymentSummary | null>(null);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [newPayment, setNewPayment] = useState({ monto_pago: '', moneda: 'HNL' as Currency, metodo_pago: 'efectivo', notas_pago: '' });
  const [conversionInfo, setConversionInfo] = useState<{convertedAmount: number, exchangeRate: number} | null>(null);
  const [applyCredit, setApplyCredit] = useState(false);
  const [creditAmount, setCreditAmount] = useState<string>('');
  const [applyingCredit, setApplyingCredit] = useState(false);
  const [showCreditConfirm, setShowCreditConfirm] = useState(false);
  const [showAdvanceModal, setShowAdvanceModal] = useState(false);
  const [savingAdvance, setSavingAdvance] = useState(false);
  const [advancePatientName, setAdvancePatientName] = useState('');
  const [advancePayment, setAdvancePayment] = useState({ monto_pago: '', moneda: 'HNL' as Currency, metodo_pago: 'efectivo', notas_pago: '' });
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [paymentToDelete, setPaymentToDelete] = useState<{id: string, amount: number, currency: string, method: string} | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  
  // Fee splits for the pending Saldo Positivo application (computed by the
  // payment modal from the treatment's real doctor/rule state, then handed
  // back through onApplyCredit so the page persists the right amounts).
  const [creditFeeSplits, setCreditFeeSplits] = useState<FeeSplitComputationRow[]>([]);
  const [creditApplicablePaymentHnl, setCreditApplicablePaymentHnl] = useState(0);
  const [paymentFeedback, setPaymentFeedback] = useState<PaymentFeedback | null>(null);
  
  // Delete treatment modal state
  const [treatmentToDelete, setTreatmentToDelete] = useState<{id: string, patientName: string, treatmentCount: number} | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  
  const pacienteId = searchParams.get('paciente_id');
  const dateRangeIsValid = isValidDateRange(dateFrom, dateTo);

  // Function to check if a specific patient has bypass activated (same as pacientes page)
  const checkPatientBypassStatus = async (pacienteId: string) => {
    try {
      // Load ALL settings for this patient (from all users)
      const { data: allPatientSettings, error: allSettingsError } = await supabase
        .from('historical_mode_settings')
        .select('bypass_historical_mode, clerk_user_id, updated_at')
        .eq('patient_id', pacienteId);
      
      // Load global setting as fallback
      const { data: globalData, error: globalError } = await supabase
        .from('app_configuration')
        .select('config_value')
        .eq('config_key', 'historical_records_enabled')
        .single();
      
      // Handle global setting
      let globalBypass = false;
      if (globalData && !globalError) {
        const globalEnabled = globalData.config_value === 'true';
        globalBypass = !globalEnabled;
      }
      
      // Handle patient-specific settings (use latest setting like other pages)
      if (allPatientSettings && allPatientSettings.length > 0 && !allSettingsError) {
        // Sort by updated_at to get latest setting (same strategy as other pages)
        const sortedSettings = allPatientSettings.sort((a, b) => 
          new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
        );
        
        // Use the latest setting
        const latestSetting = sortedSettings[sortedSettings.length - 1];
        const resolvedValue = latestSetting ? latestSetting.bypass_historical_mode : false;
        
        setPatientBypassStatus(prev => ({ ...prev, [pacienteId]: resolvedValue }));
        return resolvedValue;
      } else {
        // No patient-specific setting found, use global setting (historical mode by default)
        setPatientBypassStatus(prev => ({ ...prev, [pacienteId]: globalBypass }));
        return globalBypass;
      }
    } catch (error) {
      console.error('Error checking patient bypass status:', error);
      setPatientBypassStatus(prev => ({ ...prev, [pacienteId]: false }));
      return false;
    }
  };

  const loadAdvancePayments = async () => {
    try {
      if (pacienteId) {
        const advances = await PaymentService.getAdvancePaymentsByPatientId(pacienteId);
        // Fetch remaining credit balance for each advance payment
        const advancesWithRemaining = await Promise.all(
          advances.map(async (payment) => {
            const credit = await PatientCreditService.getCreditByPaymentId(payment.id);
            return {
              payment,
              remaining: credit?.estado === 'disponible' ? Number(credit.monto) || 0 : 0
            };
          })
        );
        // Filter out advance payments with 0 remaining balance
        setAdvancePayments(advancesWithRemaining.filter(a => a.remaining > 0));
        
        // Load total positive balance (all available credits)
        await loadTotalPositiveBalance();
      } else {
        setAdvancePayments([]);
        setTotalPositiveBalance({ HNL: 0, USD: 0 });
      }
    } catch (error) {
      console.error('Error loading advance payments:', error);
      setAdvancePayments([]);
    }
  };

  const loadTotalPositiveBalance = async () => {
    if (!pacienteId) {
      setTotalPositiveBalance({ HNL: 0, USD: 0 });
      return;
    }
    try {
      const credits = await PatientCreditService.getAvailableCredits(pacienteId);
      const hnl = credits
        .filter(c => c.moneda === 'HNL' && c.estado === 'disponible')
        .reduce((sum, c) => sum + Number(c.monto), 0);
      const usd = credits
        .filter(c => c.moneda === 'USD' && c.estado === 'disponible')
        .reduce((sum, c) => sum + Number(c.monto), 0);
      setTotalPositiveBalance({ HNL: hnl, USD: usd });
    } catch (error) {
      console.error('Error loading total positive balance:', error);
      setTotalPositiveBalance({ HNL: 0, USD: 0 });
    }
  };

  const deleteAdvancePayment = async (payment: Payment) => {
    const confirmed = window.confirm(
      `¿Eliminar el pago adelantado de ${formatCurrency(payment.monto_pago, payment.moneda)}? El Saldo Positivo asociado dejará de estar disponible.`
    );
    if (!confirmed) return;
    try {
      await PaymentService.deletePayment(payment.id);
      await loadAdvancePayments();
    } catch (error) {
      console.error('Error deleting advance payment:', error);
      alert(
        'Error al eliminar el pago adelantado: ' +
          (error instanceof Error ? error.message : 'Error desconocido')
      );
    }
  };

  useEffect(() => {
    loadAdvancePayments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pacienteId]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [searchTerm]);

  // Load patient-specific historical mode settings when pacienteId is available
  useEffect(() => {
    const loadPatientHistoricalMode = async () => {
      if (pacienteId) {
        try {
          setCurrentPatient(pacienteId);
          
          // Load patient-specific historical mode settings
          await loadPatientSettings(pacienteId);
          
          // Get patient data to determine record category
          const { PatientService } = await import('../../../services/patientService');
          const patientData = await PatientService.getPatientById(pacienteId);
          
          if (patientData) {
            // Check record category (historical, active, archived)
            const categoryInfo = getRecordCategoryInfoSync(patientData.fecha_inicio || patientData.fecha_inicio_consulta);
            setRecordCategoryInfo(categoryInfo);
          }
        } catch (error) {
          console.error('Error loading patient historical mode settings:', error);
        }
      }
    };

    loadPatientHistoricalMode();
  }, [pacienteId, loadPatientSettings]);

  // Sync preferences when they load (only on initial load)
  useEffect(() => {
    if (pagePrefs && !prefsLoading) {
      // Only set initial values from preferences, don't override user changes
      if (pagePrefs.viewMode) {
        setViewMode(pagePrefs.viewMode);
      }
      if (pagePrefs.recordsPerPage) {
        setRecordsPerPagePref(pagePrefs.recordsPerPage);
      }
      if (pagePrefs.sortBy) {
        setSortBy(pagePrefs.sortBy);
      }
      if (pagePrefs.sortOrder) {
        setSortOrder(pagePrefs.sortOrder);
      }
      if (pagePrefs.doctorFilter !== undefined) {
        setDoctorFilter(pagePrefs.doctorFilter || '');
        setDoctorFilterLabel(pagePrefs.doctorFilterLabel || '');
      }
      if (pagePrefs.paymentStatus !== undefined) {
        setPaymentStatus(pagePrefs.paymentStatus || '');
      }
      if (pagePrefs.dateFrom !== undefined) {
        setDateFrom(pagePrefs.dateFrom || '');
      }
      if (pagePrefs.dateTo !== undefined) {
        setDateTo(pagePrefs.dateTo || '');
      }
    }
  }, [pagePrefs, prefsLoading]);

  // Save view mode preference when it changes (debounced)
  useEffect(() => {
    if (!prefsLoading && pagePrefs?.viewMode !== viewMode) {
      const timeoutId = setTimeout(() => {
        updatePagePrefs({ viewMode });
      }, 500); // 500ms delay to prevent rapid saves
      return () => clearTimeout(timeoutId);
    }
  }, [viewMode, prefsLoading, pagePrefs?.viewMode, updatePagePrefs]);

  // Save records per page preference when it changes (debounced)
  useEffect(() => {
    if (!prefsLoading && recordsPerPagePref) {
      const timeoutId = setTimeout(() => {
        updatePagePrefs({ recordsPerPage: recordsPerPagePref });
      }, 500); // 500ms delay to prevent rapid saves
      return () => clearTimeout(timeoutId);
    }
  }, [recordsPerPagePref, prefsLoading, updatePagePrefs]);

  // Save sort by preference when it changes (debounced)
  useEffect(() => {
    if (!prefsLoading && sortBy) {
      const timeoutId = setTimeout(() => {
        updatePagePrefs({ sortBy });
      }, 500); // 500ms delay to prevent rapid saves
      return () => clearTimeout(timeoutId);
    }
  }, [sortBy, prefsLoading, updatePagePrefs]);

  // Save sort order preference when it changes (debounced)
  useEffect(() => {
    if (!prefsLoading && sortOrder) {
      const timeoutId = setTimeout(() => {
        updatePagePrefs({ sortOrder });
      }, 500); // 500ms delay to prevent rapid saves
      return () => clearTimeout(timeoutId);
    }
  }, [sortOrder, prefsLoading, updatePagePrefs]);

  // Save filter preferences when they change (debounced)
  useEffect(() => {
    if (!prefsLoading && (
      (pagePrefs?.doctorFilter || '') !== doctorFilter ||
      (pagePrefs?.doctorFilterLabel || '') !== doctorFilterLabel ||
      (pagePrefs?.paymentStatus || '') !== paymentStatus ||
      (pagePrefs?.dateFrom || '') !== dateFrom ||
      (pagePrefs?.dateTo || '') !== dateTo
    )) {
      const timeoutId = setTimeout(() => {
        updatePagePrefs({ doctorFilter, doctorFilterLabel, paymentStatus, dateFrom, dateTo });
      }, 500); // 500ms delay to prevent rapid saves
      return () => clearTimeout(timeoutId);
    }
  }, [doctorFilter, doctorFilterLabel, paymentStatus, dateFrom, dateTo, prefsLoading, pagePrefs?.doctorFilter, pagePrefs?.doctorFilterLabel, pagePrefs?.paymentStatus, pagePrefs?.dateFrom, pagePrefs?.dateTo, updatePagePrefs]);

  useEffect(() => {
    let active = true;
    const loadDoctorOptions = async () => {
      try {
        const response = await fetch('/api/doctors', { cache: 'no-store' });
        if (!response.ok) return;
        const payload = await response.json();
        const doctors = Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload)
            ? payload
            : [];
        if (!active) return;
        const options: DoctorFilterOption[] = doctors
          .filter((doctor: any) => doctor?.id && doctor?.name && doctor?.is_active !== false)
          .map((doctor: any) => ({
            value: String(doctor.id),
            label: String(doctor.name),
            count: 0,
          }))
          .sort((a: DoctorFilterOption, b: DoctorFilterOption) => a.label.localeCompare(b.label, 'es'));
        setApiDoctorOptions(options);
      } catch (error) {
        console.error('Error loading doctor options:', error);
      }
    };
    loadDoctorOptions();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (apiDoctorOptions.length === 0 || !doctorFilter) return;
    const selected = apiDoctorOptions.find((option) => option.value === doctorFilter);
    if (selected) {
      if (doctorFilterLabel !== selected.label) setDoctorFilterLabel(selected.label);
      return;
    }
    const normalizedFilter = normalizeDoctorName(doctorFilter);
    const normalizedLabel = normalizeDoctorName(doctorFilterLabel);
    const looseFilter = normalizeDoctorNameForMatch(doctorFilter);
    const looseLabel = normalizeDoctorNameForMatch(doctorFilterLabel);
    const match = apiDoctorOptions.find((option) => {
      const normalizedOption = normalizeDoctorName(option.label);
      if (normalizedOption === normalizedFilter || (normalizedLabel && normalizedOption === normalizedLabel)) {
        return true;
      }
      const looseOption = normalizeDoctorNameForMatch(option.label);
      return looseOption === looseFilter || (looseLabel && looseOption === looseLabel);
    });
    if (match) {
      setDoctorFilter(match.value);
      setDoctorFilterLabel(match.label);
    }
  }, [apiDoctorOptions, doctorFilter, doctorFilterLabel]);

  useEffect(() => {
    if (prefsLoading) return;
    if (!dateRangeIsValid) {
      setCompletedTreatments([]);
      setServerTotalCount(0);
      setServerTotalPages(0);
      setIsFetching(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    const loadPage = async () => {
      setIsFetching(true);
      try {
        const params = new URLSearchParams();
        params.set('page', String(currentPage));
        params.set('pageSize', String(recordsPerPagePref));
        if (debouncedSearchTerm.trim()) params.set('search', debouncedSearchTerm.trim());
        if (doctorFilter) params.set('doctorId', doctorFilter);
        if (paymentStatus) params.set('paymentStatus', paymentStatus);
        if (dateFrom) params.set('startDate', dateFrom);
        if (dateTo) params.set('endDate', dateTo);
        if (pacienteId) params.set('pacienteId', pacienteId);
        params.set('sortBy', sortBy);
        params.set('sortDir', sortOrder);

        const response = await fetch(`/api/tratamientos-completados?${params.toString()}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error || 'Error al cargar tratamientos');
        }
        const result = await response.json();
        if (cancelled) return;
        const rows = Array.isArray(result?.rows) ? result.rows : [];
        setCompletedTreatments(rows);
        setServerTotalCount(Number(result?.totalCount) || 0);
        setServerTotalPages(Number(result?.totalPages) || 0);
      } catch (error) {
        if (cancelled || (error as { name?: string })?.name === 'AbortError') return;
        console.error('Error loading completed treatments:', error);
        setCompletedTreatments([]);
        setServerTotalCount(0);
        setServerTotalPages(0);
      } finally {
        if (!cancelled) {
          setIsFetching(false);
          setLoading(false);
        }
      }
    };
    loadPage();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    pacienteId,
    currentPage,
    recordsPerPagePref,
    debouncedSearchTerm,
    doctorFilter,
    paymentStatus,
    dateFrom,
    dateTo,
    sortBy,
    sortOrder,
    dateRangeIsValid,
    reloadKey,
    prefsLoading,
  ]);

  // The create-treatment action belongs to a patient context: without one there
  // is nothing to create the treatment for, so the whole action bar stays hidden.
  const newTreatmentUrl = buildNewTreatmentUrl(pacienteId);

  const handleCreateTreatment = () => {
    if (!newTreatmentUrl) return;
    router.push(newTreatmentUrl);
  };

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const loadPatientSettingsForTreatments = async (treatments: any[]) => {
    // Get unique patient IDs from treatments
    const uniquePatientIds = [...new Set(treatments.map(t => t.paciente_id).filter(Boolean))];
    
    // Load settings for each unique patient using the same logic as pacientes page
    for (const patientId of uniquePatientIds) {
      if (!(patientId in patientBypassStatus)) {
        await checkPatientBypassStatus(patientId);
      }
    }
  };

  const loadCompletedTreatments = async () => {
    setReloadKey((previous) => previous + 1);
  };

  const hasActiveFilters = Boolean(doctorFilter || dateFrom || dateTo || paymentStatus);

  const doctorOptions = useMemo(() => {
    const options = [...apiDoctorOptions];
    if (doctorFilter && !options.some(option => option.value === doctorFilter)) {
      options.push({ value: doctorFilter, label: doctorFilterLabel || doctorFilter, count: 0 });
      options.sort((a, b) => a.label.localeCompare(b.label, 'es'));
    }
    return options;
  }, [apiDoctorOptions, doctorFilter, doctorFilterLabel]);

  const handleDoctorFilterChange = (value: string) => {
    setDoctorFilter(value);
    const match = doctorOptions.find(option => option.value === value);
    setDoctorFilterLabel(match ? match.label : '');
  };

  const clearFilters = () => {
    setDoctorFilter('');
    setDoctorFilterLabel('');
    setPaymentStatus('');
    setDateFrom('');
    setDateTo('');
  };

  // Payment management functions
  const loadPaymentInfo = async (treatmentId: string) => {
    setLoadingPayments(true);
    setShowPaymentModal(true);
    try {
      const summary = await PaymentService.getPaymentSummary(treatmentId);
      setPaymentSummary(summary);
    } catch (error) {
      console.error('Error loading payment summary:', error);
      alert('Error al cargar información de pagos');
    } finally {
      setLoadingPayments(false);
    }
  };

  const openPaymentModal = async (treatment: CompletedTreatment) => {
    setSelectedTreatment(treatment);
    await loadPaymentInfo(treatment.id);
  };

  const openAdvancePaymentModal = async () => {
    if (!pacienteId) return;
    setAdvancePayment({ monto_pago: '', moneda: 'HNL' as Currency, metodo_pago: 'efectivo', notas_pago: '' });
    setAdvancePatientName('');
    try {
      const { data: patient } = await supabase
        .from('patients')
        .select('nombre_completo')
        .eq('paciente_id', pacienteId)
        .maybeSingle();
      setAdvancePatientName(patient?.nombre_completo || '');
    } catch {
      // Patient name is cosmetic; the modal still works without it.
    }
    setShowAdvanceModal(true);
  };

  const closeAdvanceModal = () => {
    setShowAdvanceModal(false);
    setAdvancePayment({ monto_pago: '', moneda: 'HNL' as Currency, metodo_pago: 'efectivo', notas_pago: '' });
  };

  const submitAdvancePayment = async () => {
    if (!pacienteId || !advancePayment.monto_pago) {
      alert('Por favor ingrese el monto del pago');
      return;
    }

    const monto = parseFloat(advancePayment.monto_pago);
    if (!(monto > 0)) {
      alert('El monto debe ser mayor que cero');
      return;
    }

    try {
      setSavingAdvance(true);
      const result = await PaymentService.addAdvancePayment({
        paciente_id: pacienteId,
        monto_pago: monto,
        moneda: advancePayment.moneda || 'HNL',
        metodo_pago: advancePayment.metodo_pago,
        notas_pago: advancePayment.notas_pago || undefined
      });
      alert(
        `Pago adelantado registrado por ${formatCurrency(result.payment.monto_pago, result.payment.moneda)}. ` +
        `Quedó un Saldo Positivo de ${formatCurrency(result.credit.monto, result.credit.moneda)} disponible para el paciente.`
      );
      setShowAdvanceModal(false);
      await loadCompletedTreatments();
      await loadAdvancePayments();
    } catch (error) {
      console.error('Error adding advance payment:', error);
      const message = error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message)
        : 'Error desconocido';
      if (message.includes('paciente_id') || message.includes('42703')) {
        alert('Error al registrar el pago adelantado: Falta la columna payments.paciente_id. Ejecute la migración database/migrations/add_advance_payments.sql en el editor SQL de Supabase.');
      } else {
        alert('Error al registrar el pago adelantado: ' + message);
      }
      setSavingAdvance(false);
    }
  };

  const closePaymentModal = () => {
    setShowPaymentModal(false);
    setSelectedTreatment(null);
    setPaymentSummary(null);
    setNewPayment({
      monto_pago: '',
      moneda: 'HNL' as Currency,
      metodo_pago: 'efectivo',
      notas_pago: ''
    });
    setApplyCredit(false);
    setCreditAmount('');
    setCreditApplicablePaymentHnl(0);
    setPaymentFeedback(null);
  };

  const addPayment = async (feeSplits?: FeeSplitComputationRow[], applicablePaymentHnl?: number) => {
    if (!selectedTreatment || !newPayment.monto_pago) {
      setPaymentFeedback({
        type: 'error',
        title: 'Error al agregar pago',
        message: 'Por favor ingrese el monto del pago',
      });
      return;
    }

    try {
      const paymentData = {
        tratamiento_completado_id: selectedTreatment.id,
        monto_pago: parseFloat(newPayment.monto_pago),
        moneda: newPayment.moneda || 'HNL', // Ensure currency is never undefined
        metodo_pago: newPayment.metodo_pago,
        notas_pago: newPayment.notas_pago || undefined,
        fecha_pago: new Date().toISOString()
      };
      
      const result = await PaymentService.addPayment(
        paymentData,
        selectedTreatment.moneda || 'HNL',
        feeSplits,
        applicablePaymentHnl,
      );

      const summary = await PaymentService.getPaymentSummary(selectedTreatment.id);
      setPaymentSummary(summary);
      
      // Refresh the treatments list to update payment status badges
      await loadCompletedTreatments();
      await loadAdvancePayments();
      
      setNewPayment({ monto_pago: '', moneda: 'HNL' as Currency, metodo_pago: 'efectivo', notas_pago: '' });
      if (result.advance && result.advance.monto > 0) {
        setPaymentFeedback({
          type: 'success',
          title: 'Pago registrado',
          message: `Pago registrado como efectivo por ${formatCurrency(result.payment?.monto_pago || result.advance.monto, result.payment?.moneda || result.advance.moneda)}. El excedente de ${formatCurrency(result.advance.monto, result.advance.moneda)} fue guardado como Saldo Positivo del paciente.`,
        });
      } else {
        setPaymentFeedback({
          type: 'success',
          title: 'Pago registrado',
          message: 'Pago agregado exitosamente',
        });
      }
    } catch (error) {
      console.error('Error adding payment:', error);
      setPaymentFeedback({
        type: 'error',
        title: 'Error al agregar pago',
        message: getErrorMessage(error, 'No se pudo registrar el pago'),
      });
    }
  };

  const updateFeeSplitPayout = async (splitId: string, payload: FeeSplitPayoutSavePayload) => {
    if (!selectedTreatment) {
      throw new Error('No hay tratamiento seleccionado');
    }

    const response = await fetch(`/api/doctor-fee-splits/${encodeURIComponent(splitId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) {
      throw new Error(data?.error || 'No se pudo guardar la liquidación');
    }

    const summary = await PaymentService.getPaymentSummary(selectedTreatment.id);
    setPaymentSummary(summary);
  };

  const applyCreditPayment = (
    modalFeeSplits: FeeSplitComputationRow[] = [],
    applicablePaymentHnl?: number,
  ) => {
    if (!selectedTreatment || !creditAmount) {
      setPaymentFeedback({
        type: 'error',
        title: 'Error al aplicar crédito',
        message: 'Por favor ingrese el monto del crédito a aplicar',
      });
      return;
    }

    const amount = parseFloat(creditAmount);
    if (amount <= 0) {
      setPaymentFeedback({
        type: 'error',
        title: 'Error al aplicar crédito',
        message: 'El monto debe ser mayor a 0',
      });
      return;
    }

    const creditoDisponible = paymentSummary?.credito_disponible;
    const treatmentCurrency = selectedTreatment.moneda || 'HNL';
    const availableInCurrency = treatmentCurrency === 'USD' 
      ? creditoDisponible?.disponible_usd || 0 
      : creditoDisponible?.disponible_hnl || 0;

    if (amount > availableInCurrency) {
      setPaymentFeedback({
        type: 'error',
        title: 'Crédito insuficiente',
        message: `Crédito insuficiente. Disponible: ${formatCurrency(availableInCurrency, treatmentCurrency)}`,
      });
      return;
    }

    // Splits come from the modal (it owns the treating doctors + rule state),
    // already computed against the applied credit amount.
    const outstandingBalance = paymentSummary?.saldo_pendiente ?? amount;
    const effectiveApplicable = applicablePaymentHnl !== undefined && applicablePaymentHnl > 0
      ? applicablePaymentHnl
      : Math.min(amount, outstandingBalance);
    setCreditFeeSplits(modalFeeSplits);
    setCreditApplicablePaymentHnl(effectiveApplicable);
    setShowCreditConfirm(true);
  };

  const confirmApplyCredit = async () => {
    if (!selectedTreatment || !creditAmount) return;

    const amount = parseFloat(creditAmount);
    const treatmentCurrency = selectedTreatment.moneda || 'HNL';

    try {
      setApplyingCredit(true);
      const result = await PatientCreditService.applyCredit(
        selectedTreatment.paciente_id,
        selectedTreatment.id,
        amount,
        treatmentCurrency,
        `Crédito aplicado al tratamiento ${selectedTreatment.tratamiento_numero || selectedTreatment.id}`
      );

      // Overwrite the zero-amount placeholder rows the DB trigger created for
      // this payment with the real specialist/clinic split (upsert on
      // payment_id+doctor_id). Credit applications are still excluded from
      // cash inflow by isCashLedgerEntry(), but doctor_fee_splits must record
      // the specialist's honorarios owed/paid on the treatment.
      if (result.payment?.id && creditFeeSplits.length > 0) {
        const outstandingBalance = paymentSummary?.saldo_pendiente ?? amount;
        const applicableBase = creditApplicablePaymentHnl > 0
          ? creditApplicablePaymentHnl
          : Math.min(amount, outstandingBalance);
        await PaymentService.insertFeeSplits(
          result.payment.id,
          amount,
          creditFeeSplits.map(split => ({
            doctor_id: split.doctor_id,
            doctor_name: split.doctor_name,
            split_mode: split.split_mode,
            percentage: split.percentage,
            specialist_amount_hnl: split.specialist_amount_hnl,
            clinic_amount_hnl: split.clinic_amount_hnl,
            payout_status: split.payout_status,
            payout_method: split.payout_method,
            notes: split.notes,
            tratamiento_completado_id: selectedTreatment.id,
          })),
          applicableBase,
        );
      }

      const summary = await PaymentService.getPaymentSummary(selectedTreatment.id);
      setPaymentSummary(summary);
      await loadCompletedTreatments();
      await loadAdvancePayments();

      setCreditAmount('');
      setApplyCredit(false);
      setShowCreditConfirm(false);
      setCreditFeeSplits([]);
      setCreditApplicablePaymentHnl(0);
      // Success feedback will be shown via ConfirmationModal
    } catch (error) {
      console.error('Error applying credit:', error);
      setShowCreditConfirm(false);
      setPaymentFeedback({
        type: 'error',
        title: 'Error al aplicar crédito',
        message: getErrorMessage(error, 'No se pudo aplicar el saldo positivo'),
      });
    } finally {
      setApplyingCredit(false);
    }
  };

    const deletePayment = async (paymentId: string) => {
    if (!selectedTreatment) {
      return;
    }
    
    // Find payment details for modal
    const payment = paymentSummary?.pagos.find(p => p.id === paymentId);
    if (payment) {
      const paymentDetails = {
        id: payment.id,
        amount: payment.monto_pago,
        currency: payment.moneda,
        method: payment.metodo_pago
      };
      setPaymentToDelete(paymentDetails);
      setShowDeleteModal(true);
    }
  };

  const closeDeletePaymentModal = () => {
    setShowDeleteModal(false);
    setPaymentToDelete(null);
    setDeleteSuccess(false);
    setDeleteError(null);
  };

  const confirmDeletePayment = async () => {
    if (!paymentToDelete || !selectedTreatment) return;

    setDeleteError(null);
    try {
      await PaymentService.deletePayment(paymentToDelete.id);
      const summary = await PaymentService.getPaymentSummary(selectedTreatment.id);
      setPaymentSummary(summary);
      await loadCompletedTreatments();
      await loadAdvancePayments();
      setDeleteSuccess(true);
    } catch (error) {
      console.error('Error deleting payment:', error);
      setDeleteError((error as Error).message);
    }
  };

  const retryDeletePayment = () => {
    setDeleteError(null);
    setDeleteSuccess(false);
  };

  // Delete completed treatment function
  const openDeleteTreatmentModal = (treatment: any) => {
    setTreatmentToDelete({
      id: treatment.id,
      patientName: treatment.paciente?.nombre_completo || 'Paciente Desconocido',
      treatmentCount: (treatment.tratamientos_realizados?.length || 0) + (treatment.tratamientos_inventario?.length || 0)
    });
    setDeleteError(null);
  };

  const closeDeleteTreatmentModal = () => {
    setTreatmentToDelete(null);
    setDeleteError(null);
  };

  const deleteCompletedTreatment = async () => {
    if (!treatmentToDelete) return;

    setIsDeleting(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/tratamientos-completados/${treatmentToDelete.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Error al eliminar tratamiento');
      }

      // Show success message
      alert(`Tratamiento completado eliminado exitosamente.\n\nDetalles:\n- ${result.details.itemsDeleted} items eliminados\n- ${result.details.signatureRemoved ? 'Firma eliminada' : 'No había firma'}`);
      
      // Close modal and refresh treatments
      closeDeleteTreatmentModal();
      await loadCompletedTreatments();
      await loadAdvancePayments();
      
    } catch (error) {
      console.error('Error deleting treatment:', error);
      setDeleteError(error instanceof Error ? error.message : 'Error al eliminar tratamiento');
    } finally {
      setIsDeleting(false);
    }
  };

  // Calculate conversion when payment amount or currency changes
  const calculateConversion = async (amount: string, fromCurrency: Currency, toCurrency: Currency) => {
    if (!amount || parseFloat(amount) <= 0 || fromCurrency === toCurrency) {
      setConversionInfo(null);
      return;
    }

    try {
      const conversion = await currencyConversionService.convertAmount(parseFloat(amount), fromCurrency, toCurrency);
      setConversionInfo({
        convertedAmount: conversion.convertedAmount,
        exchangeRate: conversion.exchangeRate
      });
    } catch (error) {
      console.error('Error calculating conversion:', error);
      setConversionInfo(null);
    }
  };

  // Handle payment amount change with conversion calculation
  const handlePaymentAmountChange = (value: string) => {
    setNewPayment(prev => ({ ...prev, monto_pago: value }));
    if (selectedTreatment) {
      calculateConversion(value, newPayment.moneda, selectedTreatment.moneda);
    }
  };

  // Handle payment currency change with conversion calculation
  const handlePaymentCurrencyChange = (currency: Currency) => {
    setNewPayment(prev => ({ ...prev, moneda: currency }));
    if (selectedTreatment && newPayment.monto_pago) {
      calculateConversion(newPayment.monto_pago, currency, selectedTreatment.moneda);
    }
  };

  // Pagination calculations
  const totalTreatments = serverTotalCount;
  const totalPages = serverTotalPages;
  const startIndex = (currentPage - 1) * recordsPerPagePref;
  const endIndex = startIndex + recordsPerPagePref;
  const currentTreatments = completedTreatments;

  // Reset to page 1 when records per page, sort by, sort order, or any filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [recordsPerPagePref, sortBy, sortOrder, doctorFilter, paymentStatus, dateFrom, dateTo]);

  useEffect(() => {
    if (serverTotalPages > 0 && currentPage > serverTotalPages) {
      setCurrentPage(serverTotalPages);
    } else if (serverTotalPages === 0 && currentPage > 1 && !isFetching && !loading) {
      setCurrentPage(1);
    }
  }, [serverTotalPages, currentPage, isFetching, loading]);

  const handleRecordsPerPageChange = (value: number) => {
    setRecordsPerPagePref(value);
  };

  const handlePageChange = (page: number) => {
    if (page < 1) return;
    if (totalPages > 0 && page > totalPages) return;
    setCurrentPage(page);
  };

  const paginationProps = {
    totalTreatments,
    startIndex,
    endIndex,
    totalPages,
    currentPage,
    recordsPerPage: recordsPerPagePref,
    onRecordsPerPageChange: handleRecordsPerPageChange,
    onPageChange: handlePageChange,
    colorScheme: resolvedTheme,
  };

  if (loading) {
    return (
      <LoadingAnimation 
        message='Cargando Tratamientos'
        subMessage="Obteniendo tratamientos completados"
        customMessages={[
          "• Cargando tratamientos completados...",
          "• Procesando información de pacientes...",
          "• Organizando resultados..."
        ]}
      />
    );
  }

  return (
    <>
      {/* Historical Mode Banner - Only show when viewing specific patient */}
      {pacienteId && recordCategoryInfo && (
        <HistoricalBanner
          isHistorical={recordCategoryInfo?.isHistorical}
          isBypassed={bypassHistoricalMode}
          patientId={pacienteId}
          onBypassChange={async (newBypassValue) => {
            try {
              await savePatientSettings(pacienteId!, newBypassValue);
            } catch (error) {
              console.error('Failed to update bypass setting:', error);
              alert('Error al actualizar la configuración del modo histórico');
            }
          }}
          loading={false}
          compact={true}
        />
      )}
      
      {/* Main Content */}
      <main className="flex w-full max-w-7xl mx-auto flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
        {/* Top Action Bar — only for a selected patient */}
        {newTreatmentUrl && (
          <div className={cn(GLASS_PANEL, 'flex flex-wrap items-center justify-between gap-3 p-4')}>
            {/* Left side - Nuevo Tratamiento / Pago Adelantado */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => handleCreateTreatment()}
                className={BTN_PRIMARY}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Crear Nuevo Tratamiento
              </button>
              <button
                onClick={openAdvancePaymentModal}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-4 py-2.5 text-sm font-semibold text-indigo-700 backdrop-blur-sm transition-all hover:bg-indigo-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:text-indigo-300"
                title="Registrar un pago adelantado: el monto queda como Saldo Positivo disponible para el paciente, aunque aún no tenga tratamiento registrado"
              >
                <HandCoins className="h-4 w-4" aria-hidden="true" />
                Pago Adelantado
              </button>
            </div>

            {/* Right side - Volver */}
            <button
              onClick={() => {
                router.push(`/menu-navegacion?id=${encodeURIComponent(pacienteId!)}`);
              }}
              className={BTN_SECONDARY}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Volver
            </button>
          </div>
        )}

        <TreatmentFiltersBar
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          doctorFilter={doctorFilter}
          onDoctorChange={handleDoctorFilterChange}
          doctorOptions={doctorOptions}
          paymentStatus={paymentStatus}
          onPaymentStatusChange={setPaymentStatus}
          dateFrom={dateFrom}
          onDateFromChange={setDateFrom}
          dateTo={dateTo}
          onDateToChange={setDateTo}
          dateRangeInvalid={!dateRangeIsValid}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          sortBy={sortBy}
          onSortByChange={(value) => setSortBy(value)}
          sortOrder={sortOrder}
          onToggleSortOrder={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
          visibleCount={completedTreatments.length}
          totalCount={serverTotalCount}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={clearFilters}
          colorScheme={resolvedTheme}
        />
        {/* Advance payments (no treatment) — visual record that money was received */}
        {pacienteId && advancePayments.length > 0 && (
          <div>
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
                <HandCoins className="h-5 w-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                Pagos Adelantados (sin tratamiento)
              </h2>
              <div className="flex flex-wrap gap-2 text-sm font-medium text-indigo-700 dark:text-indigo-300">
                {Object.entries(
                  advancePayments.reduce<Record<string, number>>((acc, p) => {
                    const moneda = p.payment.moneda;
                    acc[moneda] = (acc[moneda] || 0) + p.remaining;
                    return acc;
                  }, {})
                ).map(([moneda, total]) => (
                  <span
                    key={moneda}
                    className="rounded-full bg-indigo-500/10 px-3 py-1 ring-1 ring-inset ring-indigo-500/20 dark:bg-indigo-500/15"
                  >
                    Disponible {moneda}: {formatCurrency(total, moneda as Currency)}
                  </span>
                ))}
              </div>
            </div>
            <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
              Pagos recibidos que quedaron como Saldo Positivo del paciente. El monto disponible disminuye al aplicar a tratamientos.
            </p>
            <div className="space-y-3">
              {advancePayments.map(({ payment, remaining }) => (
                <div
                  key={payment.id}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-4 backdrop-blur-xl dark:border-indigo-800/40 dark:bg-indigo-950/20"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                      <Coins className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900 dark:text-white">
                        <span>{formatCurrency(remaining, payment.moneda)}</span>
                        <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-xs text-indigo-700 ring-1 ring-inset ring-indigo-500/20 dark:text-indigo-200">
                          Disponible
                        </span>
                        {remaining < Number(payment.monto_pago) && (
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                            (original: {formatCurrency(Number(payment.monto_pago), payment.moneda)})
                          </span>
                        )}
                      </div>
                      <div className="truncate text-sm text-slate-500 dark:text-slate-400">
                        {SimpleTimezoneFix.formatDateForConsultationAge(payment.fecha_pago)} ·{' '}
                        {PaymentService.formatPaymentMethod(payment.metodo_pago)}
                        {payment.notas_pago ? ` · ${payment.notas_pago}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteAdvancePayment(payment)}
                    aria-label="Eliminar pago adelantado"
                    title="Eliminar pago adelantado"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 dark:text-slate-400 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Total Positive Balance (Saldo Positivo Total) - from all sources */}
        {pacienteId && (totalPositiveBalance.HNL > 0 || totalPositiveBalance.USD > 0) && (
          <div>
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
                <Wallet className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Saldo Positivo Total Disponible
              </h2>
              <div className="flex flex-wrap gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                {Object.entries(totalPositiveBalance)
                  .filter(([, amount]) => amount > 0)
                  .map(([moneda, amount]) => (
                    <span
                      key={moneda}
                      className="rounded-full bg-emerald-500/10 px-3 py-1 ring-1 ring-inset ring-emerald-500/20 dark:bg-emerald-500/15"
                    >
                      {moneda}: {formatCurrency(amount, moneda as Currency)}
                    </span>
                  ))}
              </div>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Crédito disponible del paciente (proveniente de pagos adelantados y sobre-pagos en tratamientos).
              Se reduce automáticamente al aplicar a tratamientos.
            </p>
          </div>
        )}

        <div
          aria-busy={isFetching}
          className={cn('transition-opacity duration-200', isFetching && 'opacity-60')}
        >
        {currentTreatments.length === 0 ? (
          <div className={cn(GLASS_PANEL, 'px-6 py-14 text-center')}>
            <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800/70 dark:text-slate-500">
              <ClipboardCheck className="h-8 w-8" aria-hidden="true" />
            </span>
            <h3 className="mb-2 text-xl font-semibold text-slate-700 dark:text-slate-200">
              No se encontraron tratamientos completados
            </h3>
            <p className="text-slate-500 dark:text-slate-400">
              {searchTerm ? 'No hay tratamientos que coincidan con tu búsqueda.' : 'No hay tratamientos completados registrados.'}
            </p>
          </div>
        ) : (
          <div>
            {viewMode === 'grid' ? (
              <div>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {currentTreatments.map((treatment) => (
                    <TreatmentCard
                      key={treatment.id}
                      treatment={treatment}
                      patientBypassStatus={patientBypassStatus}
                      onOpenPayments={openPaymentModal}
                      onDelete={openDeleteTreatmentModal}
                    />
                  ))}
                </div>

                {totalTreatments > 0 ? (
                  <div>
                    <TreatmentPagination {...paginationProps} variant="standalone" />
                  </div>
                ) : null}
              </div>
            ) : (
              <TreatmentTable
                treatments={currentTreatments}
                patientBypassStatus={patientBypassStatus}
                onOpenPayments={openPaymentModal}
                onDelete={openDeleteTreatmentModal}
                footer={
                  totalTreatments > 0 ? (
                    <TreatmentPagination {...paginationProps} variant="attached" />
                  ) : null
                }
              />
            )}

          </div>
        )}
        </div>
      </main>

      {/* Payment Management Modal */}
      <PaymentManagementModal
        open={showPaymentModal && Boolean(selectedTreatment)}
        onClose={closePaymentModal}
        treatment={selectedTreatment}
        paymentSummary={paymentSummary}
        loadingPayments={loadingPayments}
        newPayment={newPayment}
        conversionInfo={conversionInfo}
        applyCredit={applyCredit}
        creditAmount={creditAmount}
        applyingCredit={applyingCredit}
        onStartApplyCredit={() => {
          const treatmentCurrency = selectedTreatment?.moneda || 'HNL';
          const availableInCurrency =
            treatmentCurrency === 'USD'
              ? paymentSummary?.credito_disponible?.disponible_usd || 0
              : paymentSummary?.credito_disponible?.disponible_hnl || 0;
          setApplyCredit(true);
          setCreditAmount(
            String(Math.min(availableInCurrency, paymentSummary?.saldo_pendiente || 0))
          );
        }}
        onCreditAmountChange={setCreditAmount}
        onApplyCredit={applyCreditPayment}
        onCancelCredit={() => {
          setApplyCredit(false);
          setCreditAmount('');
        }}
        onAddPayment={addPayment}
        onDeletePayment={deletePayment}
        onUpdateFeeSplitPayout={updateFeeSplitPayout}
        onPaymentAmountChange={handlePaymentAmountChange}
        onPaymentCurrencyChange={handlePaymentCurrencyChange}
        onPaymentMethodChange={(value) =>
          setNewPayment((previous) => ({ ...previous, metodo_pago: value }))
        }
        onPaymentNotesChange={(value) =>
          setNewPayment((previous) => ({ ...previous, notas_pago: value }))
        }
      />

      {/* Pago Adelantado Modal (per patient, works without a treatment) */}
      <AdvancePaymentModal
        open={showAdvanceModal}
        onClose={closeAdvanceModal}
        patientName={advancePatientName}
        patientId={pacienteId}
        value={advancePayment}
        onChange={setAdvancePayment}
        saving={savingAdvance}
        onSubmit={submitAdvancePayment}
      />

      {/* Payment Delete Confirmation Modal */}
      <DeletePaymentModal
        open={showDeleteModal}
        onClose={closeDeletePaymentModal}
        payment={paymentToDelete}
        success={deleteSuccess}
        error={deleteError}
        onConfirm={confirmDeletePayment}
        onRetry={retryDeletePayment}
      />

      {/* Delete Treatment Confirmation Modal */}
      <DeleteTreatmentModal
        open={Boolean(treatmentToDelete)}
        onClose={closeDeleteTreatmentModal}
        treatment={treatmentToDelete}
        deleting={isDeleting}
        error={deleteError}
        onConfirm={deleteCompletedTreatment}
      />

      {/* Credit Application Confirmation Modal */}
      <ConfirmationModal
        open={showCreditConfirm}
        onClose={() => setShowCreditConfirm(false)}
        type="info"
        title="Confirmar aplicación de crédito"
        message={`¿Aplicar ${formatCurrency(parseFloat(creditAmount) || 0, selectedTreatment?.moneda || 'HNL')} de saldo positivo a este tratamiento?`}
        detail={<CreditConfirmDetail creditFeeSplits={creditFeeSplits} creditAmount={creditAmount} />}
        onConfirm={confirmApplyCredit}
        confirmText="Aplicar crédito"
        cancelText="Cancelar"
        showCancel
      />

      <ConfirmationModal
        open={Boolean(paymentFeedback)}
        onClose={() => setPaymentFeedback(null)}
        type={paymentFeedback?.type || 'error'}
        title={paymentFeedback?.title || 'Error'}
        message={paymentFeedback?.message || ''}
      />
    </>
  );
}

// Wrapper component with Suspense boundary for useSearchParams
export default function TratamientosCompletadosPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><LoadingAnimation /></div>}>
      <TratamientosCompletadosPageContent />
    </Suspense>
  );
}