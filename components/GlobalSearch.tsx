'use client';

import React, { memo, useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Search, Loader2, FileText, Sparkles, ArrowRight } from 'lucide-react';
import { PatientService } from '@/services/patientService';
import { OdontogramPilotService } from '@/services/odontogramPilotService';
import { consentimientoService } from '@/services/consentimientoService';
import { CompletedTreatmentService } from '@/services/completedTreatmentService';
import { TreatmentService } from '@/services/treatmentService';
import { Patient } from '../types/patient';
import { formatCurrency } from '../utils/currencyUtils';
import { formatPhoneDisplay, createWhatsAppUrl } from '../utils/phoneUtils';

function GlobalSearch() {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [patients, setPatients] = useState<any[]>([]);
  const [treatments, setTreatments] = useState<any[]>([]);
  const [completedTreatments, setCompletedTreatments] = useState<any[]>([]);
  const [odontograms, setOdontograms] = useState<any[]>([]);
  const [consents, setConsents] = useState<any[]>([]);
  const [promotions, setPromotions] = useState<any[]>([]);
  const [searchResults, setSearchResults] = useState<{
    patients: any[];
    treatments: any[];
    completedTreatments: any[];
    odontograms: any[];
    consents: any[];
    promotions: any[];
    pages: Array<{
      title: string;
      description: string;
      href: string;
      category: string;
      action?: string;
    }>;
    patientCentric: Array<{
      patient: any;
      completedTreatments: any[];
      odontograms: any[];
      consents: any[];
      matchedFields: string[];
      score: number;
    }>;
  }>({
    patients: [],
    treatments: [],
    completedTreatments: [],
    odontograms: [],
    consents: [],
    promotions: [],
    pages: [],
    patientCentric: []
  });
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // Load data for search
  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);

        const [patientsData, treatmentsData, completedTreatmentsData, odontogramsData, consentsData, promosRes] = await Promise.all([
          PatientService.getPatients().catch(() => [] as any[]),
          TreatmentService.getTreatments().catch(() => [] as any[]),
          CompletedTreatmentService.getAllCompletedTreatments().catch(() => [] as any[]),
          OdontogramPilotService.getAllOdontograms().catch(() => [] as any[]),
          consentimientoService.getAllConsentimientos().catch(() => [] as any[]),
          fetch('/api/promociones').then(r => r.ok ? r.json().catch(() => []) : []).catch(() => [])
        ]);

        setPatients(patientsData);
        setTreatments(treatmentsData);
        setCompletedTreatments(completedTreatmentsData);
        setOdontograms(odontogramsData);
        setConsents(consentsData);
        setPromotions(promosRes);
      } catch (error) {
        console.error('Error loading search data:', error);
        setPatients([]);
        setTreatments([]);
        setCompletedTreatments([]);
        setOdontograms([]);
        setConsents([]);
        setPromotions([]);
      } finally {
        setLoading(false);
      }
    };

    if (isOpen) {
      loadData();
    }
  }, [isOpen]);

  const openSearch = useCallback(() => {
    setIsOpen(true);
    setTimeout(() => inputRef.current?.focus(), 100);
  }, []);

  const closeSearch = useCallback(() => {
    setIsOpen(false);
    setSearchQuery('');
    setShowSearchResults(false);
  }, []);

  const [showSearchResults, setShowSearchResults] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSearch();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeSearch]);

  useEffect(() => {
    if (searchQuery.trim() === '') {
      setShowSearchResults(false);
      setSearchResults({ patients: [], treatments: [], completedTreatments: [], odontograms: [], consents: [], promotions: [], pages: [], patientCentric: [] });
      return;
    }

    const query = searchQuery.toLowerCase().trim();
    
    // Define all app pages
    const allPages = [
      { title: 'Dashboard', description: 'Panel principal', href: '/dashboard', category: 'Navegación' },
      { title: 'Pacientes', description: 'Gestión de pacientes', href: '/pacientes', category: 'Navegación' },
      { title: 'Tratamientos', description: 'Catálogo de tratamientos', href: '/tratamientos', category: 'Navegación' },
      { title: 'Tratamientos Completados', description: 'Historial de tratamientos', href: '/tratamientos-completados', category: 'Navegación' },
      { title: 'Odontograma', description: 'Diagrama dental', href: '/odontogram-pilot', category: 'Herramientas' },
      { title: 'Nueva Historia Clínica', description: 'Formulario de paciente', href: '/patient-form', category: 'Formularios' },
      { title: 'Historial de Pacientes', description: 'Registros médicos', href: '/patient-records', category: 'Registros' },
      { title: 'Menú de Navegación', description: 'Navegación rápida', href: '/menu-navegacion', category: 'Navegación' },
      { title: 'Promociones', description: 'Ofertas y promociones', href: '/promociones', category: 'Promociones' },
      { title: 'Consentimientos', description: 'Formularios de consentimiento', href: '/consentimientos', category: 'Formularios' },
      { title: 'Mi Cuenta', description: 'Configuración de perfil', href: '/account', category: 'Configuración' },
    ];
    
    // Search patients
    const filteredPatients = patients.filter(patient => {
      const searchFields = [
        patient.nombre_completo || '',
        patient.numero_identidad || '',
        patient.codigo_interno || '',
        patient.telefono || '',
        patient.codigopais + (patient.telefono || '') || '',
        patient.email || '',
        patient.contacto_emergencia || '',
        patient.contacto_telefono || '',
        patient.codigopaisemergencia + (patient.contacto_telefono || '') || '',
        patient.rep_celular || '',
        patient.codigopaisrepresentante + (patient.rep_celular || '') || '',
      ].join(' ').toLowerCase();
      
      return searchFields.includes(query);
    });

    // Search treatments
    const filteredTreatments = treatments.filter(treatment =>
      treatment.nombre?.toLowerCase().includes(query) ||
      treatment.codigo?.toLowerCase().includes(query) ||
      treatment.especialidad?.toLowerCase().includes(query)
    );

    // Search completed treatments
    const filteredCompletedTreatments = completedTreatments.filter(treatment => {
      const searchFields = [
        treatment.paciente?.nombre_completo || '',
        treatment.tratamiento?.nombre || '',
        treatment.promocion?.nombre || '',
        treatment.paciente?.numero_identidad || '',
        treatment.paciente?.telefono || '',
        treatment.paciente?.email || '',
        treatment.notas || '',
        treatment.fecha_completado || ''
      ].join(' ').toLowerCase();
      
      return searchFields.includes(query);
    });

    // Search odontograms
    const filteredOdontograms = odontograms.filter(odontogram => {
      const patient = patients.find(p => p.paciente_id === odontogram.paciente_id);
      
      const searchFields = [
        odontogram.paciente_id || '',
        patient?.nombre_completo || '',
        patient?.numero_identidad || '',
        odontogram.notas || '',
        odontogram.fecha_actualizacion || '',
        odontogram.creado_por || ''
      ].join(' ').toLowerCase();
      
      return searchFields.includes(query);
    });

    // Search consents
    const filteredConsents = consents.filter(consent => {
      const patient = patients.find(p => p.paciente_id === consent.paciente_id);
      
      const searchFields = [
        consent.paciente_id || '',
        patient?.nombre_completo || '',
        patient?.numero_identidad || '',
        consent.tipo_consentimiento || '',
        consent.nombre_consentimiento || '',
        consent.descripcion || '',
        consent.estado || '',
        consent.fecha_consentimiento || ''
      ].join(' ').toLowerCase();
      
      return searchFields.includes(query);
    });

    // Search promotions
    const filteredPromotions = promotions.filter(promotion => {
      const searchFields = [
        promotion.titulo || '',
        promotion.descripcion || '',
        promotion.descuento || '',
        promotion.tipo || '',
        promotion.codigo || '',
        promotion.fecha_inicio || '',
        promotion.fecha_fin || ''
      ].join(' ').toLowerCase();
      
      return searchFields.includes(query);
    });

    // Search pages
    const filteredPages = allPages.filter(page =>
      page.title.toLowerCase().includes(query) ||
      page.description.toLowerCase().includes(query) ||
      page.category.toLowerCase().includes(query)
    );

    // Patient-centric search
    const patientCentricResults: Array<{
      patient: any;
      completedTreatments: any[];
      odontograms: any[];
      consents: any[];
      matchedFields: string[];
      score: number;
    }> = [];

    const matchingPatients = filteredPatients.map(patient => {
      const queryLower = query.toLowerCase();
      
      let score = 0;
      const matchedFields: string[] = [];
      
      if (patient.nombre_completo?.toLowerCase().includes(queryLower)) {
        score += 100;
        matchedFields.push('nombre_completo');
      }
      
      if (patient.numero_identidad?.toLowerCase().includes(queryLower)) {
        score += 80;
        matchedFields.push('numero_identidad');
      }
      
      if (patient.codigo_interno?.toLowerCase().includes(queryLower)) {
        score += 60;
        matchedFields.push('codigo_interno');
      }
      if (patient.telefono?.toLowerCase().includes(queryLower)) {
        score += 40;
        matchedFields.push('telefono');
      }
      if (patient.email?.toLowerCase().includes(queryLower)) {
        score += 30;
        matchedFields.push('email');
      }
      if (patient.paciente_id?.toLowerCase().includes(queryLower)) {
        score += 50;
        matchedFields.push('paciente_id');
      }
      
      if (patient.contacto_emergencia?.toLowerCase().includes(queryLower)) {
        score += 10;
        matchedFields.push('contacto_emergencia');
      }
      if (patient.contacto_telefono?.toLowerCase().includes(queryLower)) {
        score += 10;
        matchedFields.push('contacto_telefono');
      }
      if (patient.rep_celular?.toLowerCase().includes(queryLower)) {
        score += 10;
        matchedFields.push('rep_celular');
      }
      
      const matches = score > 0;
      
      return { patient, score, matches, matchedFields };
    })
    .filter(result => result.matches)
    .sort((a, b) => b.score - a.score)
    .map(result => ({ ...result.patient, matchedFields: result.matchedFields, score: result.score }));

    matchingPatients.forEach(patient => {
      const patientId = patient.paciente_id || patient.numero_identidad;
      const patientName = patient.nombre_completo?.toLowerCase() || '';
      
      const patientCompletedTreatments = completedTreatments.filter(treatment => {
        const treatmentPatientName = treatment.paciente?.nombre_completo?.toLowerCase() || '';
        const treatmentPatientId = treatment.paciente?.numero_identidad || '';
        return treatmentPatientName === patientName || treatmentPatientId === patientId;
      });

      const patientOdontograms = odontograms.filter(odontogram => {
        const odontogramPacienteId = odontogram.paciente_id || '';
        if (odontogramPacienteId === patientId) return true;
        return false;
      });

      const patientConsents = consents.filter(consent => {
        const consentPacienteId = consent.paciente_id || '';
        if (consentPacienteId === patientId) return true;
        return false;
      });

      patientCentricResults.push({
        patient,
        completedTreatments: patientCompletedTreatments,
        odontograms: patientOdontograms,
        consents: patientConsents,
        matchedFields: patient.matchedFields || [],
        score: patient.score || 0
      });
    });

    setSearchResults({
      patients: filteredPatients,
      treatments: filteredTreatments,
      completedTreatments: filteredCompletedTreatments,
      odontograms: filteredOdontograms,
      consents: filteredConsents,
      promotions: filteredPromotions,
      pages: filteredPages,
      patientCentric: patientCentricResults
    });
    
    setShowSearchResults(true);
  }, [searchQuery, patients, treatments, completedTreatments, odontograms, consents, promotions]);

  const handleResultClick = (href: string) => {
    closeSearch();
    router.push(href);
  };

  const isDirectMatch = (patientData: any, index: number) => {
    return (patientData.matchedFields.includes('nombre_completo') ||
            patientData.matchedFields.includes('numero_identidad') ||
            patientData.matchedFields.includes('telefono') ||
            patientData.matchedFields.includes('email')) && index === 0;
  };

  return (
    <>
      {/* Search Trigger Button */}
      <button
        onClick={openSearch}
        className='p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg transition-colors'
        title="Búsqueda General"
      >
        <Search size={20} />
      </button>

      {/* Search Modal */}
      {isOpen && typeof window !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0"
            onClick={closeSearch}
          />
          
          {/* Modal */}
          <div
            ref={modalRef}
            className="relative w-full max-w-2xl overflow-hidden rounded-2xl bg-white dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200 dark:border-slate-200 dark:border-white/10 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.85)] divide-y divide-white/[0.07]"
          >
            {/* Search Input */}
            <div className="flex items-center h-14 px-4 border-b border-slate-200 dark:border-white/[0.07]">
              <div className="pl-1 text-slate-400 dark:text-slate-400">
                <Search size={18} />
              </div>
              <input
                ref={inputRef}
                type="text"
                placeholder="Buscar pacientes, tratamientos, páginas..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 h-full px-2 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder-slate-400 focus:outline-none"
              />
              {loading && (
                <div className="pr-1">
                  <Loader2 size={16} className="animate-spin text-slate-400 dark:text-slate-400" />
                </div>
              )}
              <button
                type="button"
                onClick={closeSearch}
                className="px-2 py-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-md transition-colors hover:bg-slate-200 dark:hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-slate-200"
                title="Cerrar búsqueda (ESC)"
              >
                <kbd>ESC</kbd>
              </button>
            </div>

            {/* Results */}
            {showSearchResults && searchQuery && (
              <div className="max-h-[60vh] overflow-y-auto p-3 space-y-2">
                {/* Patient-Centric Results */}
                {searchResults.patientCentric.length > 0 && (
                  <div className="p-3">
                    <div className="px-3 py-2 text-xs font-semibold text-teal-400 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles size={12} /> Datos del Paciente
                    </div>
                    {searchResults.patientCentric.slice(0, 3).map((patientData, index) => {
                      const p = patientData.patient;
                      const telefono = p.codigopais && p.telefono ? `${p.codigopais}${p.telefono}` : '';
                      const isDirect = isDirectMatch(patientData, index);
                      return (
                        <div
                          key={index}
                          className={`mb-2 p-3 rounded-xl border transition-all ${
                            isDirect
                              ? 'bg-teal-500/10 border-teal-500/20'
                              : 'bg-white/5 border-slate-200 dark:border-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <div className={`font-medium text-sm ${
                               isDirect ? 'text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-300'
                            }`}>
                              {p.nombre_completo || 'Sin nombre'}
                            </div>
                            {p.numero_identidad && (
                              <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400 px-1.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5">
                                ID: {p.numero_identidad}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 mb-2">
                            {p.telefono && (
                              <a
                                href={createWhatsAppUrl(telefono)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300 hover:underline"
                                title="Abrir chat de WhatsApp"
                              >
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                                {formatPhoneDisplay(p.telefono, p.codigopais || '504')}
                              </a>
                            )}
                            {p.contacto_emergencia && (
                              <span className="text-[10px] font-medium text-slate-400 px-1.5 py-0.5 rounded-full border border-slate-200 dark:border-white/10 bg-white/5">
                                Contacto: {p.contacto_emergencia}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-2.5">
                            {patientData.odontograms && patientData.odontograms.length > 0 && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleResultClick(`/odontogram-pilot?id=${p.paciente_id}&version=${patientData.odontograms[0].version}`);
                                }}
                                className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100/40 dark:bg-white/[0.04] hover:bg-teal-500/15 hover:text-teal-300 text-slate-600 dark:text-slate-400 transition-colors"
                              >
                                {patientData.odontograms.length} odontograma(s)
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleResultClick(`/tratamientos-completados?paciente_id=${p.paciente_id}`);
                              }}
                              className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100/40 dark:bg-white/[0.04] hover:bg-teal-500/15 hover:text-teal-300 text-slate-600 dark:text-slate-400 transition-colors"
                            >
                              Tratamientos Completados
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleResultClick(`/notas-linea-de-tiempo?id=${p.paciente_id}`);
                              }}
                              className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100/40 dark:bg-white/[0.04] hover:bg-teal-500/15 hover:text-teal-300 text-slate-600 dark:text-slate-400 transition-colors"
                            >
                              Notas - Línea de Tiempo
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleResultClick(`/presupuestos?id=${p.paciente_id}`);
                              }}
                              className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100/40 dark:bg-white/[0.04] hover:bg-teal-500/15 hover:text-teal-300 text-slate-600 dark:text-slate-400 transition-colors"
                            >
                              Presupuestos
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleResultClick(`/patient-preview/${p.paciente_id}`);
                              }}
                              className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100/40 dark:bg-white/[0.04] hover:bg-teal-500/15 hover:text-teal-300 text-slate-600 dark:text-slate-400 transition-colors"
                            >
                              Ver ficha completa
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleResultClick(`/menu-navegacion?id=${p.paciente_id}`);
                              }}
                              className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100/40 dark:bg-white/[0.04] hover:bg-teal-500/15 hover:text-teal-300 text-slate-600 dark:text-slate-400 transition-colors"
                            >
                              Menú
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Pages */}
                {searchResults.pages.length > 0 && (
                  <div className={`p-3 ${searchResults.patientCentric.length > 0 ? 'border-t border-slate-200 dark:border-white/10' : ''}`}>
                    <div className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <FileText size={12} /> Páginas
                    </div>
                    {searchResults.pages.map((page, index) => (
                      <div
                        key={index}
                        className="flex items-center justify-between px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer transition-colors"
                        onClick={() => handleResultClick(page.href)}
                      >
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">{page.title}</div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">{page.category}</div>
                        </div>
                        <ArrowRight size={14} className="text-slate-600 dark:text-slate-400" />
                      </div>
                    ))}
                  </div>
                )}

                {/* Treatments */}
                {searchResults.treatments.length > 0 && (
                  <div className="p-3 border-t border-slate-200 dark:border-white/10">
                    <div className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Tratamientos</div>
                    {searchResults.treatments.slice(0, 3).map((treatment) => (
                      <div
                        key={treatment.id}
                        className="flex items-center justify-between px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer transition-colors"
                        onClick={() => handleResultClick('/tratamientos')}
                      >
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">{treatment.nombre}</div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">{treatment.codigo} • {treatment.especialidad}</div>
                        </div>
                        <ArrowRight size={14} className="text-slate-600 dark:text-slate-400" />
                      </div>
                    ))}
                  </div>
                )}

                {/* Completed Treatments */}
                {searchResults.completedTreatments.length > 0 && (
                  <div className="p-3 border-t border-slate-200 dark:border-white/10">
                    <div className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Tratamientos Completados</div>
                    {searchResults.completedTreatments.slice(0, 3).map((treatment) => (
                      <div
                        key={treatment.id}
                        className="px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer transition-colors"
                        onClick={() => handleResultClick(`/tratamientos-completados/${treatment.id}/view`)}
                      >
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {treatment.tratamientos_realizados?.[0]?.nombre_tratamiento || 'Tratamiento desconocido'}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {new Date(treatment.fecha_cita).toLocaleDateString('es-HN')} • {treatment.paciente?.nombre_completo || 'Paciente desconocido'} • {formatCurrency(treatment.total_final)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Odontograms */}
                {searchResults.odontograms.length > 0 && (
                  <div className="p-3 border-t border-slate-200 dark:border-white/10">
                    <div className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Odontogramas</div>
                    {searchResults.odontograms
                      .sort((a: any, b: any) => new Date(b.fecha_actualizacion).getTime() - new Date(a.fecha_actualizacion).getTime())
                      .slice(0, 3)
                      .map((odontogram: any) => {
                        const patient = patients.find(p => p.paciente_id === odontogram.paciente_id);
                        return (
                        <div
                          key={odontogram.id}
                          className="px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer transition-colors"
                          onClick={() => handleResultClick(`/odontogram-pilot?id=${odontogram.paciente_id}&version=${odontogram.version}`)}
                        >
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            Odontograma v{odontogram.version} • {patient?.nombre_completo || 'Sin paciente'}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">
                            {odontogram.datos_odontograma?.fecha || odontogram.fecha_actualizacion} • {odontogram.notas?.substring(0, 50) || 'Sin notas'}
                          </div>
                        </div>
                        );
                      })}
                  </div>
                )}

                {/* Consents */}
                {searchResults.consents.length > 0 && (
                  <div className="p-3 border-t border-slate-200 dark:border-white/10">
                    <div className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Consentimientos</div>
                    {searchResults.consents.slice(0, 3).map((consent: any) => {
                        const patient = patients.find(p => p.paciente_id === consent.paciente_id);
                        return (
                      <div
                        key={consent.id}
                        className="px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer transition-colors"
                        onClick={() => handleResultClick(`/consentimientos/${consent.id}/preview`)}
                      >
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {consent.tipo_consentimiento || 'Consentimiento'}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {patient?.nombre_completo || 'Sin paciente'} • {consent.fecha_consentimiento}
                        </div>
                      </div>
                        );
                      })}
                  </div>
                )}

                {/* Promotions */}
                {searchResults.promotions.length > 0 && (
                  <div className="p-3 border-t border-slate-200 dark:border-white/10">
                    <div className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Promociones</div>
                    {searchResults.promotions.slice(0, 3).map((promotion) => (
                      <div
                        key={promotion.id}
                        className="px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer transition-colors"
                        onClick={() => handleResultClick('/promociones')}
                      >
                        <div className="font-medium text-slate-900 dark:text-slate-100">{promotion.titulo || 'Promoción sin título'}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {promotion.descripcion && `${promotion.descripcion.substring(0, 50)}${promotion.descripcion.length > 50 ? '...' : ''}`}
                          {promotion.tipo && ` • ${promotion.tipo}`}
                          {promotion.descuento && ` • ${promotion.descuento}% descuento`}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* No Results */}
                {searchResults.patientCentric.length === 0 && 
                 searchResults.pages.length === 0 && 
                 searchResults.treatments.length === 0 &&
                 searchResults.completedTreatments.length === 0 &&
                 searchResults.odontograms.length === 0 &&
                 searchResults.consents.length === 0 &&
                 searchResults.promotions.length === 0 && (
                  <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-400">
                    No se encontraron resultados para &ldquo;{searchQuery}&rdquo;
                  </div>
                )}
              </div>
            )}

            {/* Empty state */}
            {!searchQuery && (
              <div className="p-3 space-y-2">
                <div className="flex flex-col items-center justify-center pt-6 pb-3">
                  <Search size={32} className="mx-auto text-slate-600" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">Escribe para buscar pacientes, tratamientos, páginas y más...</p>
                </div>
              </div>
            )}

            {/* Command palette footer */}
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-white/[0.05] flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="h-3 w-3 rounded border border-slate-500"></span>
                  <span>↑↓ Navegar</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-3 w-3 rounded border border-slate-500"></span>
                  <span>↵ Abrir</span>
                </span>
              </div>
              <span className="flex items-center gap-1">
                <span className="h-3 w-3 rounded border border-slate-500"></span>
                <span>ESC Cerrar</span>
              </span>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

export default memo(GlobalSearch);
