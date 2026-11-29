import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import {
  ChartData,
  ToothMeasurement,
  ToothClinicalData,
  ActiveIndices,
  ViewStatus,
  SurfaceId,
  FurcationSite,
  FDIToothNumber,
  CHART_TEMPLATE,
  ALL_TEETH,
  calculateAL,
  DEFAULT_ACTIVE_INDICES,
} from '@/lib/types';
import { buildChartDataFromStudy } from '@/lib/utils/studyToChart';
import {
  calculateChartStatistics,
  ChartIndexSummary,
  EMPTY_INDEX_SUMMARY,
  isToothPresent,
  isToothCharted,
  readNumber,
} from '@/lib/utils/periodontalAnalysis';
import { getApplicableSurfaces } from '@/lib/utils/chartGeometry';
import { getTableSiteSurfaces } from '@/lib/constants/surfaces';

interface ChartState {
  chartData: ChartData;
  toothMeasurements: ToothMeasurement[];
  deletedRowsStack: { row: ToothMeasurement; index: number }[];

  // Undo history stack: capped snapshot history for mutating clinical actions.
  past: ChartStateSnapshot[];
  MAX_UNDO_STEPS: number;

  viewStatus: ViewStatus;
  isGmInverted: boolean;
  isMirrored: boolean;
  activeIndices: ActiveIndices;
  activeRemoteControl: string;
  isOverlayMode: boolean;

  hasClinicalData: boolean;
  isDirty: boolean;

  setChartData: (data: Partial<ChartData>) => void;
  updateField: (key: string, value: any) => void;
  updateToothMeasurement: (index: number, field: string, value: any) => void;
  deleteToothRow: (index: number) => void;
  restoreLastDeletedRow: () => void;
  undo: () => void;
  clearAll: () => void;
  setViewStatus: (status: ViewStatus) => void;
  toggleGmInverted: () => void;
  toggleMirrored: () => void;
  setActiveIndices: (indices: Partial<ActiveIndices>) => void;
  setActiveRemoteControl: (mode: string) => void;
  setOverlayMode: (enabled: boolean) => void;
  calculateAllAL: () => void;
  calculateAL: () => void;
  calculateIndices: () => ChartIndexSummary;
  collectDataAsJson: () => ChartData;
  reset: () => void;
  markDirty: (dirty: boolean) => void;
  initializeFromPatient: (patientId: string, patientName: string) => void;
  loadFromApiData: (apiData: any) => void;
  prepareApiPayload: () => any;
  handleToothSurfaceClick: (tooth: number, surfaceId: string, type: 'bop' | 'pi', value: boolean) => void;
  toggleToothIndex: (tooth: number, type: 'bop' | 'pi') => void;
  updateToothSurface: (tooth: number, surface: SurfaceId, field: string, value: any) => void;
  toggleBop: (tooth: number, surface: SurfaceId) => void;
  togglePlaque: (tooth: number, surface: SurfaceId) => void;
  toggleToothPresence: (tooth: number) => void;
  cycleImplantStatus: (tooth: number) => void;
  setFurcation: (tooth: number, site: string, grade: number) => void;
  setMobility: (tooth: number, grade: number) => void;
}

const INDEX_SURFACES: SurfaceId[] = ['mb', 'b', 'db', 'mp', 'p', 'dp', 'ml', 'l', 'dl'];

/** Snapshot of the full clinical chart state used by the undo stack. */
export interface ChartStateSnapshot {
  chartData: ChartData;
  toothMeasurements: ToothMeasurement[];
  viewStatus: ViewStatus;
  isGmInverted: boolean;
  isMirrored: boolean;
  activeIndices: ActiveIndices;
  activeRemoteControl: string;
  isOverlayMode: boolean;
}

const initialToothMeasurements: ToothMeasurement[] = ALL_TEETH.map(tooth => ({
  diente: String(tooth),
  vestibular: { mesial: '', medio: '', distal: '' },
  palatino: { mesial: '', medio: '', distal: '' },
  movilidad: '0',
  sangrado: false,
  placa: false,
  observaciones: '',
}));

const initialState: ChartState = {
  chartData: CHART_TEMPLATE,
  toothMeasurements: initialToothMeasurements,
  deletedRowsStack: [],
  past: [],
  MAX_UNDO_STEPS: 50,

  viewStatus: 2,
  // The site defaults isGmInverted to its locale check isUSA (js/script.js:300-305):
  // false for lang=es, so a positive GM means recession and AL = PD - GM.
  isGmInverted: false,
  isMirrored: false,
  activeIndices: DEFAULT_ACTIVE_INDICES,
  activeRemoteControl: 'pockets',
  isOverlayMode: false,

  hasClinicalData: false,
  isDirty: false,

  setChartData: () => {},
  updateField: () => {},
  updateToothMeasurement: () => {},
  deleteToothRow: () => {},
  restoreLastDeletedRow: () => {},
  undo: () => {},
  clearAll: () => {},
  setViewStatus: () => {},
  toggleGmInverted: () => {},
  toggleMirrored: () => {},
  setActiveIndices: () => {},
  setActiveRemoteControl: () => {},
  setOverlayMode: () => {},
  calculateAllAL: () => {},
  calculateAL: () => {},
  calculateIndices: () => EMPTY_INDEX_SUMMARY,
  collectDataAsJson: () => CHART_TEMPLATE,
  reset: () => {},
  markDirty: () => {},
  initializeFromPatient: () => {},
  loadFromApiData: () => {},
  prepareApiPayload: () => ({}),
  handleToothSurfaceClick: () => {},
  toggleToothIndex: () => {},
  updateToothSurface: () => {},
  toggleBop: () => {},
  togglePlaque: () => {},
  toggleToothPresence: () => {},
  cycleImplantStatus: () => {},
  setFurcation: () => {},
  setMobility: () => {},
};

// Push a deep clone of the current clinical state onto the undo stack, unless
// the chart data is identical to the last snapshot (avoids duplicate entries
// when blurring an input with the same value).
function pushSnapshot(get: () => ChartState, set: (fn: (draft: ChartState) => void) => void) {
  const state = get();
  const last = state.past[state.past.length - 1];
  if (
    last &&
    JSON.stringify(state.chartData) === JSON.stringify(last.chartData) &&
    JSON.stringify(state.toothMeasurements) === JSON.stringify(last.toothMeasurements)
  ) {
    return;
  }
  const snapshot: ChartStateSnapshot = {
    chartData: JSON.parse(JSON.stringify(state.chartData)),
    toothMeasurements: JSON.parse(JSON.stringify(state.toothMeasurements)),
    viewStatus: state.viewStatus,
    isGmInverted: state.isGmInverted,
    isMirrored: state.isMirrored,
    activeIndices: { ...state.activeIndices },
    activeRemoteControl: state.activeRemoteControl,
    isOverlayMode: state.isOverlayMode,
  };
  set((draft) => {
    draft.past = [...draft.past, snapshot].slice(-draft.MAX_UNDO_STEPS);
  });
}

export const useChartStore = create<ChartState>()(
  immer((set, get) => ({
    ...initialState,

    setChartData: (newData) => {
      pushSnapshot(get, set);
      set((state) => {
        Object.assign(state.chartData, newData);
        // The store flag is the single source of truth for the GM sign; an
        // imported chart may carry its own flag, so adopt it here.
        if (typeof newData.isGmInverted === 'boolean') {
          state.isGmInverted = newData.isGmInverted;
        }
        state.chartData.isGmInverted = state.isGmInverted;
        state.isDirty = true;
      });
    },


    updateField: (key, value) => {
      pushSnapshot(get, set);
      set((state) => {
        if (key.includes('.')) {
          const parts = key.split('.');
          let target = state.chartData as Record<string, any>;
          for (let i = 0; i < parts.length - 1; i++) {
            if (typeof target[parts[i]] !== 'object' || target[parts[i]] === null) {
              target[parts[i]] = {};
            }
            target = target[parts[i]];
          }
          target[parts[parts.length - 1]] = value;
        } else {
          state.chartData[key] = value;
        }
        state.isDirty = true;
      });

      if (key.startsWith('pd_') || key.startsWith('gm_')) {
        get().calculateAllAL();
      }
      if (key.startsWith('pi_') || key.startsWith('bop_')) {
        get().calculateIndices();
      }
    },

    updateToothMeasurement: (index, field, value) => {
      pushSnapshot(get, set);
      set((state) => {
      if (field.includes('.')) {
        const [parent, child] = field.split('.');
        const parentKey = parent as keyof ToothMeasurement;
        const currentValue = state.toothMeasurements[index][parentKey];

        if (typeof currentValue === 'object' && currentValue !== null) {
          state.toothMeasurements[index] = {
            ...state.toothMeasurements[index],
            [parentKey]: { ...currentValue, [child]: value },
          };
        }
      } else {
        state.toothMeasurements[index] = {
          ...state.toothMeasurements[index],
          [field]: value,
        };
      }
      state.isDirty = true;
      });
    },

    deleteToothRow: (index) => {
      pushSnapshot(get, set);
      set((state) => {
        const row = state.toothMeasurements[index];
        state.deletedRowsStack.push({ row, index });
        state.toothMeasurements = state.toothMeasurements.filter((_, i) => i !== index);
        state.isDirty = true;
      });
    },

    restoreLastDeletedRow: () => {
      pushSnapshot(get, set);
      set((state) => {
        if (state.deletedRowsStack.length > 0) {
          const { row, index } = state.deletedRowsStack[state.deletedRowsStack.length - 1];
          const updated = [...state.toothMeasurements];
          updated.splice(index, 0, row);
          state.toothMeasurements = updated;
          state.deletedRowsStack = state.deletedRowsStack.slice(0, -1);
          state.isDirty = true;
        }
      });
    },

    undo: () => {
      set((state) => {
        if (state.past.length === 0) return;
        const snapshot = state.past[state.past.length - 1];
        state.chartData = JSON.parse(JSON.stringify(snapshot.chartData));
        state.toothMeasurements = JSON.parse(JSON.stringify(snapshot.toothMeasurements));
        state.viewStatus = snapshot.viewStatus;
        state.isGmInverted = snapshot.isGmInverted;
        state.isMirrored = snapshot.isMirrored;
        state.activeIndices = { ...snapshot.activeIndices };
        state.activeRemoteControl = snapshot.activeRemoteControl;
        state.isOverlayMode = snapshot.isOverlayMode;
        state.past = state.past.slice(0, -1);
        state.isDirty = true;
      });
    },

    clearAll: () => {
      pushSnapshot(get, set);
      set((state) => {
        // Preserve tooth presence (present/missing) so teeth stay chartable;
        // only the clinical parameters are cleared.
        const toothPresence = ALL_TEETH.reduce((acc, tooth) => {
          acc[`tooth_${tooth}`] = state.chartData[`tooth_${tooth}`];
          return acc;
        }, {} as Record<string, string | undefined>);
        state.chartData = {
          ...CHART_TEMPLATE,
          ...toothPresence,
          patient_number: state.chartData.patient_number,
          patient_first_name: state.chartData.patient_first_name,
          patient_last_name: state.chartData.patient_last_name,
          patient_dob: state.chartData.patient_dob,
          date: state.chartData.date,
          date_saved: state.chartData.date_saved,
          clinician: state.chartData.clinician,
          doctor_id: state.chartData.doctor_id,
          isGmInverted: state.isGmInverted,
        };
        ALL_TEETH.forEach(tooth => {
          const surfaces = ['mb', 'b', 'db', 'mp', 'p', 'dp', 'ml', 'l', 'dl'] as const;
          surfaces.forEach(surf => {
            state.chartData[`pd_${tooth}_${surf}`] = 0;
            state.chartData[`gm_${tooth}_${surf}`] = 0;
            state.chartData[`bop_${tooth}_${surf}`] = '0';
            state.chartData[`pi_${tooth}_${surf}`] = '0';
          });
          state.chartData[`mobility_${tooth}`] = 0;
          state.chartData[`implant_${tooth}`] = 0;
          state.chartData[`note_${tooth}`] = '';
          ['b', 'mp', 'dp', 'l'].forEach(site => {
            state.chartData[`furcation_${tooth}_${site}`] = 0;
          });
        });
        state.toothMeasurements = initialToothMeasurements.map(tm => ({
          ...tm,
          vestibular: { ...tm.vestibular },
          palatino: { ...tm.palatino },
        }));
        state.deletedRowsStack = [];
        state.hasClinicalData = false;
        state.isDirty = true;
      });
      get().calculateAllAL();
    },

    setViewStatus: (status) => set((state) => {
      state.viewStatus = status;
      state.chartData.viewStatus = status;
    }),

    toggleGmInverted: () => {
      pushSnapshot(get, set);
      set((state) => {
        state.isGmInverted = !state.isGmInverted;
        state.chartData.isGmInverted = state.isGmInverted;
      });
      get().calculateAllAL();
    },

    toggleMirrored: () => {
      pushSnapshot(get, set);
      set((state) => {
        state.isMirrored = !state.isMirrored;
        state.chartData.isMirrored = state.isMirrored;
      });
    },

    setActiveIndices: (indices) => {
      pushSnapshot(get, set);
      set((state) => {
        state.activeIndices = { ...state.activeIndices, ...indices };
        state.chartData.active_indices = state.activeIndices;
      });
    },

    setActiveRemoteControl: (mode) => set((state) => {
      state.activeRemoteControl = mode;
    }),

    setOverlayMode: (enabled) => set((state) => {
      state.isOverlayMode = enabled;
    }),

    calculateAllAL: () => set((state) => {
      const isInverted = state.isGmInverted;
      const surfaces: SurfaceId[] = ['mb', 'b', 'db', 'mp', 'p', 'dp', 'ml', 'l', 'dl'];

      ALL_TEETH.forEach(tooth => {
        surfaces.forEach(surface => {
          const pdKey = `pd_${tooth}_${surface}`;
          const gmKey = `gm_${tooth}_${surface}`;
          const alKey = `al_${tooth}_${surface}`;

          const pd = parseFloat(state.chartData[pdKey]) || 0;
          const gm = parseFloat(state.chartData[gmKey]) || 0;

          state.chartData[alKey] = calculateAL(pd, gm, isInverted);
        });
      });
    }),
    calculateAL: () => get().calculateAllAL(),

    calculateIndices: () => {
      const stats = calculateChartStatistics(get().chartData);

      set((state) => {
        state.chartData.indice_placa = Number(stats.plaquePercent.toFixed(1));
        state.chartData.indice_sangrado = Number(stats.bopPercent.toFixed(1));
      });

      return {
        bopPercent: stats.bopPercent,
        plaquePercent: stats.plaquePercent,
        meanPd: stats.meanPd,
        meanAl: stats.meanAl,
      };
    },

    collectDataAsJson: () => {
      const state = get();
      return {
        ...state.chartData,
        viewStatus: state.viewStatus,
        isGmInverted: state.isGmInverted,
        isMirrored: state.isMirrored,
        active_indices: state.activeIndices,
      };
    },

    reset: () => set(initialState),

    markDirty: (dirty) => set((state) => {
      state.isDirty = dirty;
    }),

    initializeFromPatient: (patientId, patientName) => {
      pushSnapshot(get, set);
      const initialChartData: ChartData = { ...CHART_TEMPLATE };
      ALL_TEETH.forEach(tooth => {
        initialChartData[`tooth_${tooth}`] = '1';
        const surfaces = ['mb', 'b', 'db', 'mp', 'p', 'dp', 'ml', 'l', 'dl'] as const;
        surfaces.forEach(surf => {
          initialChartData[`pd_${tooth}_${surf}`] = 0;
          initialChartData[`gm_${tooth}_${surf}`] = 0;
          initialChartData[`bop_${tooth}_${surf}`] = '0';
          initialChartData[`pi_${tooth}_${surf}`] = '0';
        });
        initialChartData[`mobility_${tooth}`] = 0;
        initialChartData[`implant_${tooth}`] = 0;
        initialChartData[`note_${tooth}`] = '';
      });

      set((state) => {
        state.chartData = {
          ...initialChartData,
          patient_number: patientId,
          patient_first_name: patientName.split(' ')[0] || '',
          patient_last_name: patientName.split(' ').slice(1).join(' ') || '',
          date: new Date().toISOString().split('T')[0],
          date_saved: new Date().toISOString(),
          clinician: '',
          doctor_id: '',
          indice_placa: 0,
          indice_sangrado: 0,
          nivel_insercion_clinica: '',
          furcaciones: 'no-evaluado',
          observaciones_generales: '',
          objetivo_estudio: '',
          plan_tratamiento: {},
          isGmInverted: state.isGmInverted,
        };
        state.toothMeasurements = initialToothMeasurements.map(tm => ({
          ...tm,
          vestibular: { ...tm.vestibular },
          palatino: { ...tm.palatino },
        }));
        state.deletedRowsStack = [];
        state.hasClinicalData = false;
        state.isDirty = false;
      });

      get().calculateAllAL();
    },

    loadFromApiData: (apiData) => {
      pushSnapshot(get, set);
      set((state) => {
        if (!apiData) return;

        const loadedChartData: ChartData = {
          ...buildChartDataFromStudy(apiData),
          viewStatus: state.viewStatus,
          isGmInverted: state.isGmInverted,
          isMirrored: state.isMirrored,
          active_indices: state.activeIndices,
        };

        const mediciones = Array.isArray(apiData.mediciones)
          ? apiData.mediciones
          : Array.isArray(apiData.mediciones_periodontales)
            ? apiData.mediciones_periodontales
            : [];

        if (mediciones.length > 0) {
          state.toothMeasurements = mediciones.map((m: any) => ({
            diente: m.numero_diente || m.diente,
            vestibular: {
              mesial: m.vestibular_mesial?.toString() || m.vestibular?.mesial?.toString() || '',
              medio: m.vestibular_medio?.toString() || m.vestibular?.medio?.toString() || '',
              distal: m.vestibular_distal?.toString() || m.vestibular?.distal?.toString() || '',
            },
            palatino: {
              mesial: m.palatino_mesial?.toString() || m.palatino?.mesial?.toString() || '',
              medio: m.palatino_medio?.toString() || m.palatino?.medio?.toString() || '',
              distal: m.palatino_distal?.toString() || m.palatino?.distal?.toString() || '',
            },
            movilidad: (m.movilidad || '0').toString(),
            sangrado: m.sangrado || false,
            placa: m.placa || false,
            observaciones: m.observaciones_diente || m.observaciones || '',
          }));
        }

        state.chartData = loadedChartData;

        state.hasClinicalData = true;
        state.isDirty = false;
      });

      // AL is derived from the loaded PD/GM values, so recompute it instead of
      // trusting whatever the study happened to carry.
      get().calculateAllAL();
    },

    prepareApiPayload: () => {
      const state = get();
      const chart = state.chartData;

      // Signed GM (-99..99) must survive the round trip, so the clamp keeps
      // the sign and only bounds the magnitude.
      const toNumber = (value: unknown): number | null => {
        const parsed = parseFloat(String(value));
        if (!Number.isFinite(parsed)) return null;
        return parsed >= -99 && parsed <= 99 ? parsed : null;
      };

      const mediciones = ALL_TEETH.filter(tooth =>
        isToothPresent(chart, tooth as FDIToothNumber),
      ).map(tooth => {
        const { vestibular, palatino } = getTableSiteSurfaces(tooth);
        const vestibularValues = [vestibular[0], vestibular[1], vestibular[2]];
        const palatinoValues = [palatino[0], palatino[1], palatino[2]];

        const siteValue = (surface: SurfaceId, prefix: 'pd' | 'gm' | 'al') => {
          const raw = chart[`${prefix}_${tooth}_${surface}`];
          if (raw === undefined || raw === null || raw === '') return null;
          return toNumber(raw);
        };

        const anyFlag = (prefix: string) =>
          getApplicableSurfaces(tooth).some(surface => {
            const value = chart[`${prefix}_${tooth}_${surface}`];
            return value === '1' || value === 1 || value === true;
          });

        // Per-site BOP/plaque flags keep the chart's site-level precision;
        // the tooth-level sangrado/placa booleans stay for legacy readers.
        const siteFlag = (prefix: 'bop' | 'pi', surface: SurfaceId): boolean => {
          const value = chart[`${prefix}_${tooth}_${surface}`];
          return value === '1' || value === 1 || value === true;
        };

        // Furcation grades (0..3) persist per site; 0/unset ships as null so
        // only real findings land in the DB.
        const furcationValue = (site: FurcationSite): number | null => {
          const grade = readNumber(chart[`furcation_${tooth}_${site}`]);
          return grade >= 1 ? grade : null;
        };

        return {
          diente: String(tooth),
          vestibular: {
            mesial: siteValue(vestibularValues[0], 'pd'),
            medio: siteValue(vestibularValues[1], 'pd'),
            distal: siteValue(vestibularValues[2], 'pd'),
          },
          palatino: {
            mesial: siteValue(palatinoValues[0], 'pd'),
            medio: siteValue(palatinoValues[1], 'pd'),
            distal: siteValue(palatinoValues[2], 'pd'),
          },
          vestibularGm: {
            mesial: siteValue(vestibularValues[0], 'gm'),
            medio: siteValue(vestibularValues[1], 'gm'),
            distal: siteValue(vestibularValues[2], 'gm'),
          },
          palatinoGm: {
            mesial: siteValue(palatinoValues[0], 'gm'),
            medio: siteValue(palatinoValues[1], 'gm'),
            distal: siteValue(palatinoValues[2], 'gm'),
          },
          vestibularAl: {
            mesial: siteValue(vestibularValues[0], 'al'),
            medio: siteValue(vestibularValues[1], 'al'),
            distal: siteValue(vestibularValues[2], 'al'),
          },
          palatinoAl: {
            mesial: siteValue(palatinoValues[0], 'al'),
            medio: siteValue(palatinoValues[1], 'al'),
            distal: siteValue(palatinoValues[2], 'al'),
          },
          movilidad: parseInt(String(chart[`mobility_${tooth}`])) || 0,
          sangrado: anyFlag('bop'),
          sangradoVestibular: {
            mesial: siteFlag('bop', vestibularValues[0]),
            medio: siteFlag('bop', vestibularValues[1]),
            distal: siteFlag('bop', vestibularValues[2]),
          },
          sangradoPalatino: {
            mesial: siteFlag('bop', palatinoValues[0]),
            medio: siteFlag('bop', palatinoValues[1]),
            distal: siteFlag('bop', palatinoValues[2]),
          },
          placa: anyFlag('pi'),
          placaVestibular: {
            mesial: siteFlag('pi', vestibularValues[0]),
            medio: siteFlag('pi', vestibularValues[1]),
            distal: siteFlag('pi', vestibularValues[2]),
          },
          placaPalatino: {
            mesial: siteFlag('pi', palatinoValues[0]),
            medio: siteFlag('pi', palatinoValues[1]),
            distal: siteFlag('pi', palatinoValues[2]),
          },
          implante: parseInt(String(chart[`implant_${tooth}`])) || 0,
          furcacionB: furcationValue('b'),
          furcacionMp: furcationValue('mp'),
          furcacionDp: furcationValue('dp'),
          furcacionL: furcationValue('l'),
          observaciones: chart[`note_${tooth}`] || '',
        };
      });

      const indicePlaca = parseFloat(String(chart.indice_placa));
      const indiceSangrado = parseFloat(String(chart.indice_sangrado));
      const clampIndex = (value: number) => Math.min(100, Math.max(0, value));
      const furcaciones = ['no-evaluado', 'grado1', 'grado2', 'grado3'].includes(chart.furcaciones)
        ? chart.furcaciones
        : 'no-evaluado';

      return {
        paciente_id: chart.patient_number,
        doctor_id: chart.doctor_id || null,
        atendido_por: chart.clinician || null,
        fecha_estudio: chart.date,
        indice_placa: Number.isFinite(indicePlaca) ? clampIndex(indicePlaca) : null,
        indice_sangrado: Number.isFinite(indiceSangrado) ? clampIndex(indiceSangrado) : null,
        nivel_insercion_clinica: chart.nivel_insercion_clinica || null,
        furcaciones,
        observaciones_generales: chart.observaciones_generales || null,
        objetivo_estudio: chart.objetivo_estudio || null,
        plan_tratamiento: chart.plan_tratamiento || {},
        clasificacion: chart.clasificacion || null,
        interval_data: chart.interval_data || null,
        general_health_data: chart.general_health_data || null,
        mediciones,
      };
    },

    handleToothSurfaceClick: (tooth: number, surfaceId: string, type: 'bop' | 'pi', value: boolean) => {
      pushSnapshot(get, set);
      set((state) => {
        getApplicableSurfaces(tooth as FDIToothNumber).forEach(surface => {
          state.chartData[`${type}_${tooth}_${surface}`] = value ? '1' : '0';
        });
        state.isDirty = true;

        const toothIndex = state.toothMeasurements.findIndex(tm => parseInt(tm.diente, 10) === tooth);
        if (toothIndex !== -1) {
          if (type === 'bop') {
            state.toothMeasurements[toothIndex].sangrado = value;
          } else {
            state.toothMeasurements[toothIndex].placa = value;
          }
        }
      });

      get().calculateIndices();
    },

    toggleToothIndex: (tooth: number, type: 'bop' | 'pi') => {
      const current = INDEX_SURFACES.some(surface => {
        const value = get().chartData[`${type}_${tooth}_${surface}`];
        return value === '1' || value === 1;
      });
      get().handleToothSurfaceClick(tooth, 'b', type, !current);
    },

    updateToothSurface: (tooth: number, surface: SurfaceId, field: string, value: any) => {
      get().updateField(`${field}_${tooth}_${surface}`, value);
    },

    toggleBop: (tooth: number, surface: SurfaceId) => {
      // BOP is locked while the position is Ausente without an implant
      // (peri-implant BOP stays measurable on purpose).
      if (!isToothCharted(get().chartData, tooth as FDIToothNumber)) return;
      const key = `bop_${tooth}_${surface}`;
      const current = get().chartData[key] === '1' || get().chartData[key] === 1;

      pushSnapshot(get, set);
      set((state) => {
        state.chartData[key] = current ? '0' : '1';
        state.isDirty = true;
      });

      get().calculateIndices();
    },

    togglePlaque: (tooth: number, surface: SurfaceId) => {
      // Plaque is locked while the position is Ausente without an implant
      // (peri-implant plaque stays measurable on purpose).
      if (!isToothCharted(get().chartData, tooth as FDIToothNumber)) return;
      const key = `pi_${tooth}_${surface}`;
      const current = get().chartData[key] === '1' || get().chartData[key] === 1;

      pushSnapshot(get, set);
      set((state) => {
        state.chartData[key] = current ? '0' : '1';
        state.isDirty = true;
      });

      get().calculateIndices();
    },

    toggleToothPresence: (tooth: number) => {
      const key = `tooth_${tooth}`;
      const present = isToothPresent(get().chartData, tooth as FDIToothNumber);

      pushSnapshot(get, set);
      set((state) => {
        state.chartData[key] = present ? '0' : '1';

        if (present) {
          INDEX_SURFACES.forEach(surface => {
            state.chartData[`pd_${tooth}_${surface}`] = 0;
            state.chartData[`gm_${tooth}_${surface}`] = 0;
            state.chartData[`al_${tooth}_${surface}`] = 0;
            state.chartData[`bop_${tooth}_${surface}`] = '0';
            state.chartData[`pi_${tooth}_${surface}`] = '0';
          });
          state.chartData[`mobility_${tooth}`] = 0;
          state.chartData[`implant_${tooth}`] = 0;
          ['b', 'mp', 'dp', 'l'].forEach(site => {
            state.chartData[`furcation_${tooth}_${site}`] = 0;
          });
          state.chartData[`note_${tooth}`] = '';
        }

        state.isDirty = true;
      });

      get().calculateAllAL();
      get().calculateIndices();
    },

    cycleImplantStatus: (tooth: number) => {
      const current = parseInt(get().chartData[`implant_${tooth}`], 10) || 0;
      const next = (current + 1) % 4;

      pushSnapshot(get, set);
      set((state) => {
        state.chartData[`implant_${tooth}`] = next;
        // An implanted tooth has no furcation to grade: activating the implant
        // clears any recorded grades so hidden data can't persist behind the
        // locked furcation selector.
        if (next !== 0) {
          ['b', 'mp', 'dp', 'l'].forEach(site => {
            state.chartData[`furcation_${tooth}_${site}`] = 0;
          });
        }
        state.isDirty = true;
      });
    },

    setFurcation: (tooth: number, site: string, grade: number) => {
      // Furcation grading is locked while the tooth carries an implant or is
      // marked Ausente.
      if ((parseInt(get().chartData[`implant_${tooth}`], 10) || 0) !== 0) return;
      if (!isToothPresent(get().chartData, tooth as FDIToothNumber)) return;
      pushSnapshot(get, set);
      set((state) => {
        state.chartData[`furcation_${tooth}_${site}`] = grade;
        state.isDirty = true;
      });
    },

    setMobility: (tooth: number, grade: number) => {
      // Mobility is locked while the position is Ausente without an implant
      // (peri-implant mobility stays measurable on purpose).
      if (!isToothCharted(get().chartData, tooth as FDIToothNumber)) return;
      pushSnapshot(get, set);
      set((state) => {
        state.chartData[`mobility_${tooth}`] = grade;
        state.isDirty = true;
      });
    },
  }))
);