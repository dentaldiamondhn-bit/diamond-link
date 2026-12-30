import { Currency } from '../utils/currencyUtils';

export interface Treatment {
  id?: number;
  codigo: string;
  nombre: string;
  especialidad: string;
  precio: number;
  moneda: Currency; // New field for currency
  notas?: string; // Notes field for additional treatment information
  veces_realizado: number; // Counter for how many times this treatment has been performed
  activo: boolean;
  default_specialist_split_mode?: 'percentage' | 'fixed_amount' | null;
  default_specialist_split_value?: number | null;
  doctor_id?: string | null;
  creado_en?: string;
  actualizado_en?: string;
}

export interface Laboratorio {
  id?: string;
  codigo?: string;
  nombre: string;
  especialidad?: string;
  laboratorio_nombre?: string | null;
  precio: number;
  costo_laboratorio: number;
  moneda: Currency;
  descripcion?: string | null;
  veces_realizado?: number;
  activo?: boolean;
  tratamiento_origen_id?: number | null;
  default_specialist_split_mode?: 'percentage' | 'fixed_amount' | null;
  default_specialist_split_value?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface LaboratorioOrder {
  id?: string;
  paciente_id: string;
  laboratorio_id?: string | null;
  nombre_trabajo: string;
  laboratorio: string;
  color_guia?: string | null;
  fecha_envio: string;
  fecha_entrega_estimada?: string | null;
  estado: string;
  notas?: string | null;
  creado_en?: string;
  actualizado_en?: string;
}

export interface Promotion {
  id?: number;
  codigo: string;
  nombre: string;
  descuento: number;
  precio_original: number;
  precio_promocional: number;
  moneda: Currency; // New field for currency
  fecha_inicio: string;
  fecha_fin: string;
  activo: boolean;
  veces_realizado: number; // Counter for how many times this promotion has been used
  creado_en?: string;
  actualizado_en?: string;
}
