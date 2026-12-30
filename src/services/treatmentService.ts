import { Currency } from '../utils/currencyUtils';
import { Treatment, Promotion } from '../types/treatment';
import { Paquete, PaqueteTratamiento } from '../types/paquete';
import { Insumo } from '../types/insumo';
import { supabase, createServiceClient } from '../lib/supabase';

export class TreatmentService {
  // Specialty to code prefix mapping
  private static readonly SPECIALTY_PREFIXES: { [key: string]: string } = {
    // From tratamientos-completados page
    'Preventiva': 'PR',
    'Diagnostico': 'DX',
    'Laboratiorio': 'LA',
    'Endodoncia': 'EN',
    'Paido': 'PA',
    'PERIO': 'PE',
    'CIRU': 'CI',
    'General': 'GX',
    // From tratamientos page
    'Odontología General': 'OG',
    'Ortodoncia': 'OR',
    'Periodoncia': 'PE',
    'Cirugía Oral y Maxilofacial': 'CI',
    'Odontopediatría': 'OP',
    'Rehabilitación Oral': 'RO',
    'Implantología': 'IM',
    'Operatoria': 'OPR',
    'Estetica': 'ES',
    'Patología Bucal': 'PB',
    'Radiología Dental': 'RD',
    'Sal Pública Dental': 'SP'
  };

  // Generate next available code for a specialty
  static async generateNextCode(specialty: string): Promise<string> {
    try {
      const prefix = this.SPECIALTY_PREFIXES[specialty];
      if (!prefix) {
        throw new Error(`No code prefix found for specialty: ${specialty}`);
      }

      // Get existing treatments for this specialty
      const { data: existingTreatments, error } = await supabase
        .from('tratamientos')
        .select('codigo')
        .eq('especialidad', specialty)
        .like('codigo', `${prefix}%`)
        .order('codigo', { ascending: false });

      if (error) {
        console.error('Error fetching existing treatments:', error);
        throw error;
      }

      // Extract existing numbers and find the next one
      const existingNumbers = existingTreatments?.map(t => {
        const match = t.codigo.match(new RegExp(`^${prefix}(\\d+)$`));
        return match ? parseInt(match[1]) : 0;
      }) || [];

      const maxNumber = Math.max(...existingNumbers, 0);
      const nextNumber = maxNumber + 1;
      
      // Format with leading zeros (2 digits)
      return `${prefix}${nextNumber.toString().padStart(2, '0')}`;
    } catch (error) {
      console.error('Error generating next code:', error);
      throw error;
    }
  }

  // Generate next available promotion code
  static async generateNextPromotionCode(): Promise<string> {
    try {
      // Get existing promotions
      const { data: existingPromotions, error } = await supabase
        .from('promociones')
        .select('codigo')
        .like('codigo', 'P%')
        .order('codigo', { ascending: false });

      if (error) {
        console.error('Error fetching existing promotions:', error);
        throw error;
      }

      // Extract existing numbers and find the next one
      const existingNumbers = existingPromotions?.map(p => {
        const match = p.codigo.match(/^P(\d+)$/);
        return match ? parseInt(match[1]) : 0;
      }) || [];

      const maxNumber = Math.max(...existingNumbers, 0);
      const nextNumber = maxNumber + 1;
      
      // Format with leading zeros (3 digits for promotions)
      return `P${nextNumber.toString().padStart(3, '0')}`;
    } catch (error) {
      console.error('Error generating next promotion code:', error);
      throw error;
    }
  }
  // Tratamientos CRUD operations
  static async createTreatment(treatmentData: Omit<Treatment, 'id' | 'creado_en' | 'actualizado_en'>) {
    try {
      const { data, error } = await supabase
        .from('tratamientos')
        .insert([{
          codigo: treatmentData.codigo,
          nombre: treatmentData.nombre,
          especialidad: treatmentData.especialidad,
          precio: treatmentData.precio,
          moneda: treatmentData.moneda,
          notas: treatmentData.notas || null,
          veces_realizado: treatmentData.veces_realizado,
          activo: treatmentData.activo,
          default_specialist_split_mode: treatmentData.default_specialist_split_mode || null,
          default_specialist_split_value: treatmentData.default_specialist_split_value ?? null,
          doctor_id: treatmentData.doctor_id ?? null,
          creado_en: new Date().toISOString(),
          actualizado_en: new Date().toISOString()
        }])
        .select();

      if (error) {
        console.error('Error creating treatment:', error);
        throw error;
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error creating treatment:', error);
      throw error;
    }
  }

  static async getTreatments(options: { doctorId?: string; role?: string } = {}) {
    try {
      let query = supabase
        .from('tratamientos')
        .select('*')
        .order('creado_en', { ascending: false });

      // Doctor-scoped visibility: doctors see only their own treatments plus
      // global (doctor_id IS NULL) legacy treatments. Admin and tech_support
      // see everything; no filter applied.
      if (options.role === 'doctor' && options.doctorId) {
        query = query.or(`doctor_id.is.null,doctor_id.eq.${options.doctorId}`);
      } else if (options.doctorId) {
        query = query.eq('doctor_id', options.doctorId);
      }

      const { data, error } = await query;

      if (error) {
        console.error('Error fetching treatments:', error);
        // Check if it's a "relation does not exist" error
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          console.log('tratamientos table does not exist, returning empty array');
          return [];
        }
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error fetching treatments:', error);
      // Check if it's a "relation does not exist" error
      if (error instanceof Error && error.message.includes('does not exist')) {
        console.log('tratamientos table does not exist, returning empty array');
        return [];
      }
      throw error;
    }
  }

  static async getTreatmentById(id: number) {
    try {
      const { data, error } = await supabase
        .from('tratamientos')
        .select('*')
        .eq('id', id)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          console.error('Treatment not found:', id);
          throw new Error('Tratamiento no encontrado');
        }
        console.error('Error fetching treatment:', error);
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Unexpected error fetching treatment:', error);
      throw error;
    }
  }

  static async updateTreatment(id: number, updates: Partial<Treatment>) {
    try {
      const { data, error } = await supabase
        .from('tratamientos')
        .update({
          ...updates,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select();

      if (error) {
        console.error('Error updating treatment:', error);
        throw error;
      }

      if (!data || data.length === 0) {
        throw new Error('Tratamiento no encontrado');
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error updating treatment:', error);
      throw error;
    }
  }

  static async deleteTreatment(id: number) {
    try {
      const { error } = await supabase
        .from('tratamientos')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Error deleting treatment:', error);
        throw error;
      }

      return true;
    } catch (error) {
      console.error('Unexpected error deleting treatment:', error);
      throw error;
    }
  }

  static async incrementTreatmentCounter(id: number, increment: number = 1) {
    try {
      // First get current treatment to get current counter
      const treatment = await this.getTreatmentById(id);
      
      if (!treatment) {
        throw new Error('Tratamiento no encontrado');
      }

      // Increment the counter
      const { data, error } = await supabase
        .from('tratamientos')
        .update({
          veces_realizado: treatment.veces_realizado + increment,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select();

      if (error) {
        console.error('Error incrementing treatment counter:', error);
        throw error;
      }

      if (!data || data.length === 0) {
        throw new Error('Tratamiento no encontrado');
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error incrementing treatment counter:', error);
      throw error;
    }
  }

  static async searchTreatments(searchTerm: string): Promise<Treatment[]> {
    try {
      const { data, error } = await supabase
        .from('tratamientos')
        .select('*')
        .or(`nombre.ilike.%${searchTerm}%,descripcion.ilike.%${searchTerm}%,codigo.ilike.%${searchTerm}%,especialidad.ilike.%${searchTerm}%,notas.ilike.%${searchTerm}%`)
        .order('nombre', { ascending: true });

      if (error) {
        console.error('Error searching treatments:', error);
        // Check if it's a "relation does not exist" error
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          console.log('tratamientos table does not exist, returning empty array');
          return [];
        }
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Error in searchTreatments:', error);
      // Check if it's a "relation does not exist" error
      if (error instanceof Error && error.message.includes('does not exist')) {
        console.log('tratamientos table does not exist, returning empty array');
        return [];
      }
      throw error;
    }
  }

  // Promociones CRUD operations
  static async createPromotion(promotionData: Omit<Promotion, 'id' | 'creado_en' | 'actualizado_en'>) {
    try {
      const { data, error } = await supabase
        .from('promociones')
        .insert([{
          codigo: promotionData.codigo,
          nombre: promotionData.nombre,
          descuento: promotionData.descuento,
          precio_original: promotionData.precio_original,
          precio_promocional: promotionData.precio_promocional,
          moneda: promotionData.moneda,
          fecha_inicio: promotionData.fecha_inicio,
          fecha_fin: promotionData.fecha_fin,
          activo: promotionData.activo,
          veces_realizado: 0, // Start at 0 for new promotions
          creado_en: new Date().toISOString(),
          actualizado_en: new Date().toISOString()
        }])
        .select();

      if (error) {
        console.error('Error creating promotion:', error);
        throw error;
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error creating promotion:', error);
      throw error;
    }
  }

  static async getPromotions() {
    try {
      const { data, error } = await supabase
        .from('promociones')
        .select('*')
        .order('creado_en', { ascending: false });

      if (error) {
        console.error('Error fetching promotions:', error);
        // Check if it's a "relation does not exist" error
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          console.log('promociones table does not exist, returning empty array');
          return [];
        }
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error fetching promotions:', error);
      // Check if it's a "relation does not exist" error
      if (error instanceof Error && error.message.includes('does not exist')) {
        console.log('promociones table does not exist, returning empty array');
        return [];
      }
      throw error;
    }
  }

  static async getPromotionById(id: number) {
    try {
      const { data, error } = await supabase
        .from('promociones')
        .select('*')
        .eq('id', id)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          console.error('Promotion not found:', id);
          throw new Error('Promoción no encontrada');
        }
        console.error('Error fetching promotion:', error);
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Unexpected error fetching promotion:', error);
      throw error;
    }
  }

  static async updatePromotion(id: number, updates: Partial<Promotion>) {
    try {
      const { data, error } = await supabase
        .from('promociones')
        .update({
          ...updates,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select();

      if (error) {
        console.error('Error updating promotion:', error);
        throw error;
      }

      if (!data || data.length === 0) {
        throw new Error('Promoción no encontrada');
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error updating promotion:', error);
      throw error;
    }
  }

  static async deletePromotion(id: number) {
    try {
      const { error } = await supabase
        .from('promociones')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Error deleting promotion:', error);
        throw error;
      }

      return true;
    } catch (error) {
      console.error('Unexpected error deleting promotion:', error);
      throw error;
    }
  }

  static async incrementPromotionCounter(id: number) {
    try {
      // First get current promotion to get current counter
      const promotion = await this.getPromotionById(id);
      
      if (!promotion) {
        throw new Error('Promoción no encontrada');
      }

      // Increment the counter
      const { data, error } = await supabase
        .from('promociones')
        .update({
          veces_realizado: promotion.veces_realizado + 1,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select();

      if (error) {
        console.error('Error incrementing promotion counter:', error);
        throw error;
      }

      if (!data || data.length === 0) {
        throw new Error('Promoción no encontrada');
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error incrementing promotion counter:', error);
      throw error;
    }
  }

  // Paquetes CRUD operations
  static async getPaquetes(): Promise<Paquete[]> {
    try {
      const { data, error } = await supabase
        .from('paquetes')
        .select('*')
        .order('creado_en', { ascending: false });

      if (error) {
        console.error('Error fetching paquetes:', error);
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error fetching paquetes:', error);
      throw error;
    }
  }

  static async createPaquete(paqueteData: Omit<Paquete, 'id' | 'creado_en' | 'actualizado_en'>): Promise<Paquete> {
    try {
      const { data, error } = await supabase
        .from('paquetes')
        .insert([{
          codigo: paqueteData.codigo,
          nombre: paqueteData.nombre,
          descripcion: paqueteData.descripcion || null,
          precio_total: paqueteData.precio_total,
          moneda: paqueteData.moneda,
          max_pacientes: paqueteData.max_pacientes,
          veces_vendido: 0,
          activo: paqueteData.activo,
          creado_en: new Date().toISOString(),
          actualizado_en: new Date().toISOString()
        }])
        .select()
        .single();

      if (error) {
        console.error('Error creating paquete:', error);
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Unexpected error creating paquete:', error);
      throw error;
    }
  }

  static async updatePaquete(id: number, paqueteData: Partial<Paquete>): Promise<Paquete> {
    try {
      const { data, error } = await supabase
        .from('paquetes')
        .update({
          ...paqueteData,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('Error updating paquete:', error);
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Unexpected error updating paquete:', error);
      throw error;
    }
  }

  static async deletePaquete(id: number): Promise<void> {
    try {
      const { error } = await supabase
        .from('paquetes')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Error deleting paquete:', error);
        throw error;
      }
    } catch (error) {
      console.error('Unexpected error deleting paquete:', error);
      throw error;
    }
  }

  static async getPaqueteById(id: number): Promise<Paquete> {
    try {
      const { data, error } = await supabase
        .from('paquetes')
        .select('*')
        .eq('id', id)
        .single();

      if (error) {
        console.error('Error fetching paquete:', error);
        throw error;
      }

      if (!data) {
        throw new Error('Paquete no encontrado');
      }

      return data;
    } catch (error) {
      console.error('Unexpected error fetching paquete:', error);
      throw error;
    }
  }

  static async addTratamientoToPaquete(paqueteId: number, tratamientoId: number, cantidad: number = 1): Promise<void> {
    try {
      const { error } = await supabase
        .from('paquetes_tratamientos')
        .insert([{
          paquete_id: paqueteId,
          tratamiento_id: tratamientoId,
          cantidad: cantidad
        }]);

      if (error) {
        console.error('Error adding tratamiento to paquete:', error);
        throw error;
      }
    } catch (error) {
      console.error('Unexpected error adding tratamiento to paquete:', error);
      throw error;
    }
  }

  static async removeTratamientoFromPaquete(paqueteId: number, tratamientoId: number): Promise<void> {
    try {
      const { error } = await supabase
        .from('paquetes_tratamientos')
        .delete()
        .eq('paquete_id', paqueteId)
        .eq('tratamiento_id', tratamientoId);

      if (error) {
        console.error('Error removing tratamiento from paquete:', error);
        throw error;
      }
    } catch (error) {
      console.error('Unexpected error removing tratamiento from paquete:', error);
      throw error;
    }
  }

  static async getPaqueteTratamientos(paqueteId: number): Promise<PaqueteTratamiento[]> {
    try {
      const { data, error } = await supabase
        .from('paquetes_tratamientos')
        .select(`
          *,
          tratamiento:tratamientos!inner(
            id,
            codigo,
            nombre,
            especialidad,
            precio,
            moneda
          )
        `)
        .eq('paquete_id', paqueteId);

      if (error) {
        console.error('Error fetching paquete tratamientos:', error);
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error fetching paquete tratamientos:', error);
      throw error;
    }
  }

  static async generateNextPaqueteCode(): Promise<string> {
    try {
      // Get existing paquetes
      const { data: existingPaquetes, error } = await supabase
        .from('paquetes')
        .select('codigo')
        .like('codigo', 'B%')
        .order('codigo', { ascending: false });

      if (error) {
        console.error('Error fetching existing paquetes:', error);
        throw error;
      }

      // Extract existing numbers and find next one
      const existingNumbers = existingPaquetes?.map(p => {
        const match = p.codigo.match(/^B(\d+)$/);
        return match ? parseInt(match[1]) : 0;
      }) || [];

      const maxNumber = Math.max(...existingNumbers, 0);
      const nextNumber = maxNumber + 1;
      
      // Format with leading zeros (3 digits for paquetes)
      return `B${nextNumber.toString().padStart(3, '0')}`;
    } catch (error) {
      console.error('Error generating next paquete code:', error);
      throw error;
    }
  }

  static async searchPaquetes(searchTerm: string): Promise<Paquete[]> {
    try {
      const { data, error } = await supabase
        .from('paquetes')
        .select('*')
        .or(`nombre.ilike.%${searchTerm}%,codigo.ilike.%${searchTerm}%`)
        .order('nombre', { ascending: true });

      if (error) {
        console.error('Error searching paquetes:', error);
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error searching paquetes:', error);
      throw error;
    }
  }

  static async searchPromotions(searchTerm: string): Promise<Promotion[]> {
    try {
      const { data, error } = await supabase
        .from('promociones')
        .select('*')
        .or(`nombre.ilike.%${searchTerm}%,codigo.ilike.%${searchTerm}%`)
        .order('nombre', { ascending: true });

      if (error) {
        console.error('Error searching promotions:', error);
        // Check if it's a "relation does not exist" error
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          console.log('promociones table does not exist, returning empty array');
          return [];
        }
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Error in searchPromotions:', error);
      // Check if it's a "relation does not exist" error
      if (error instanceof Error && error.message.includes('does not exist')) {
        console.log('promociones table does not exist, returning empty array');
        return [];
      }
      throw error;
    }
  }

  static async incrementPaqueteCounter(paqueteId: number): Promise<void> {
    try {
      const { error } = await supabase.rpc('increment_paquete_counter', { 
        paquete_id: paqueteId 
      });
      
      if (error) {
        console.error('Error incrementing paquete counter:', error);
        throw error;
      }
    } catch (error) {
      console.error('Unexpected error incrementing paquete counter:', error);
      throw error;
    }
  }

  // Insumos CRUD operations
  static async getInsumos(): Promise<Insumo[]> {
    try {
      const { data, error } = await supabase
        .from('insumos')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching insumos:', error);
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error fetching insumos:', error);
      throw error;
    }
  }

  static async createInsumo(insumoData: Omit<Insumo, 'id' | 'created_at' | 'updated_at'>): Promise<Insumo> {
    try {
      const { data, error } = await supabase
        .from('insumos')
        .insert([{
          codigo: insumoData.codigo,
          nombre: insumoData.nombre,
          descripcion: insumoData.descripcion || null,
          precio: insumoData.precio,
          moneda: insumoData.moneda,
          activo: insumoData.activo,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }])
        .select()
        .single();

      if (error) {
        console.error('Error creating insumo:', error);
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Unexpected error creating insumo:', error);
      throw error;
    }
  }

  static async updateInsumo(id: string, insumoData: Partial<Insumo>): Promise<Insumo> {
    try {
      const { data, error } = await supabase
        .from('insumos')
        .update({
          ...insumoData,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('Error updating insumo:', error);
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Unexpected error updating insumo:', error);
      throw error;
    }
  }

  static async deleteInsumo(id: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('insumos')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Error deleting insumo:', error);
        throw error;
      }
    } catch (error) {
      console.error('Unexpected error deleting insumo:', error);
      throw error;
    }
  }

  static async searchInsumos(searchTerm: string): Promise<Insumo[]> {
    try {
      const { data, error } = await supabase
        .from('insumos')
        .select('*')
        .or(`nombre.ilike.%${searchTerm}%,codigo.ilike.%${searchTerm}%`)
        .order('nombre', { ascending: true });

      if (error) {
        console.error('Error searching insumos:', error);
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error searching insumos:', error);
      throw error;
    }
  }

  static async generateNextInsumoCode(): Promise<string> {
    try {
      const { data: existingInsumos, error } = await supabase
        .from('insumos')
        .select('codigo')
        .like('codigo', 'I%')
        .order('codigo', { ascending: false });

      if (error) {
        console.error('Error fetching existing insumos:', error);
        throw error;
      }

      const existingNumbers = existingInsumos?.map(i => {
        const match = i.codigo.match(/^I(\d+)$/);
        return match ? parseInt(match[1]) : 0;
      }) || [];

      const maxNumber = Math.max(...existingNumbers, 0);
      const nextNumber = maxNumber + 1;

      return `I${nextNumber.toString().padStart(3, '0')}`;
    } catch (error) {
      console.error('Error generating next insumo code:', error);
      throw error;
    }
  }

  // Generate next available laboratorio code (RO prefix for Rehabilitación Oral)
  static async generateNextLaboratorioCode(): Promise<string> {
    try {
      const { data: existingLaboratorios, error } = await supabase
        .from('laboratorios')
        .select('codigo')
        .like('codigo', 'RO%')
        .order('codigo', { ascending: false });

      if (error) {
        console.error('Error fetching existing laboratorios:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          console.log('laboratorios table does not exist, returning RO01');
          return 'RO01';
        }
        throw error;
      }

      const existingNumbers = existingLaboratorios?.map(l => {
        const match = l.codigo.match(/^RO(\d+)$/);
        return match ? parseInt(match[1]) : 0;
      }) || [];

      const maxNumber = Math.max(...existingNumbers, 0);
      const nextNumber = maxNumber + 1;

      return `RO${nextNumber.toString().padStart(2, '0')}`;
    } catch (error) {
      console.error('Error generating next laboratorio code:', error);
      throw error;
    }
  }

  // Laboratorios catalog CRUD operations
  static async getLaboratorios(options: { doctorId?: string; role?: string } = {}): Promise<any[]> {
    try {
      let query = supabase
        .from('laboratorios')
        .select('*')
        .order('created_at', { ascending: false });

      // Doctor-scoped visibility: doctors see only their own laboratorios plus
      // global (doctor_id IS NULL) legacy laboratorios. Admin and tech_support
      // see everything; no filter applied.
      if (options.role === 'doctor' && options.doctorId) {
        query = query.or(`doctor_id.is.null,doctor_id.eq.${options.doctorId}`);
      } else if (options.doctorId) {
        query = query.eq('doctor_id', options.doctorId);
      }

      const { data, error } = await query;

      if (error) {
        console.error('Error fetching laboratorios:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          console.log('laboratorios table does not exist, returning empty array');
          return [];
        }
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error fetching laboratorios:', error);
      if (error instanceof Error && error.message.includes('does not exist')) {
        console.log('laboratorios table does not exist, returning empty array');
        return [];
      }
      throw error;
    }
  }

  static async createLaboratorio(laboratorioData: any, doctorId?: string) {
    try {
      const serviceSupabase = createServiceClient();
      const { data, error } = await serviceSupabase
        .from('laboratorios')
        .insert([{
          codigo: laboratorioData.codigo || null,
          nombre: laboratorioData.nombre,
          especialidad: laboratorioData.especialidad || 'Rehabilitación Oral',
          laboratorio_nombre: laboratorioData.laboratorio_nombre || null,
          precio: laboratorioData.precio || 0,
          costo_laboratorio: laboratorioData.costo_laboratorio || 0,
          moneda: laboratorioData.moneda || 'HNL',
          descripcion: laboratorioData.descripcion || null,
          veces_realizado: laboratorioData.veces_realizado || 0,
          activo: laboratorioData.activo !== false,
          doctor_id: doctorId || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }])
        .select();

      if (error) {
        console.error('Error creating laboratorio:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          console.log('laboratorios table does not exist');
          throw new Error('La tabla de laboratorios no existe. Ejecuta la migración primero.');
        }
        throw error;
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error creating laboratorio:', error);
      throw error;
    }
  }

  static async updateLaboratorio(id: string, updates: any, doctorId?: string, role?: string) {
    try {
      const serviceSupabase = createServiceClient();
      let query = serviceSupabase
        .from('laboratorios')
        .update({
          ...updates,
          updated_at: new Date().toISOString()
        })
        .eq('id', id);

      // Doctor-scoped visibility: doctors can only update their own laboratorios
      if (role === 'doctor' && doctorId) {
        query = query.or(`doctor_id.is.null,doctor_id.eq.${doctorId}`);
      }

      const { data, error } = await query.select();

      if (error) {
        console.error('Error updating laboratorio:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          throw new Error('La tabla de laboratorios no existe. Ejecuta la migración primero.');
        }
        throw error;
      }

      if (!data || data.length === 0) {
        throw new Error('Laboratorio no encontrado');
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error updating laboratorio:', error);
      throw error;
    }
  }

  static async deleteLaboratorio(id: string, doctorId?: string, role?: string) {
    try {
      const serviceSupabase = createServiceClient();
      let query = serviceSupabase
        .from('laboratorios')
        .delete()
        .eq('id', id);

      // Doctor-scoped visibility: doctors can only delete their own laboratorios
      if (role === 'doctor' && doctorId) {
        query = query.or(`doctor_id.is.null,doctor_id.eq.${doctorId}`);
      }

      const { error } = await query;

      if (error) {
        console.error('Error deleting laboratorio:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          throw new Error('La tabla de laboratorios no existe. Ejecuta la migración primero.');
        }
        throw error;
      }

      return true;
    } catch (error) {
      console.error('Unexpected error deleting laboratorio:', error);
      throw error;
    }
  }

  static async searchLaboratorios(searchTerm: string, options: { doctorId?: string; role?: string } = {}): Promise<any[]> {
    try {
      let query = supabase
        .from('laboratorios')
        .select('*')
        .or(`nombre.ilike.%${searchTerm}%,codigo.ilike.%${searchTerm}%,laboratorio_nombre.ilike.%${searchTerm}%`)
        .order('nombre', { ascending: true });

      // Doctor-scoped visibility
      if (options.role === 'doctor' && options.doctorId) {
        query = query.or(`doctor_id.is.null,doctor_id.eq.${options.doctorId}`);
      } else if (options.doctorId) {
        query = query.eq('doctor_id', options.doctorId);
      }

      const { data, error } = await query;

      if (error) {
        console.error('Error searching laboratorios:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          console.log('laboratorios table does not exist, returning empty array');
          return [];
        }
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Error in searchLaboratorios:', error);
      if (error instanceof Error && error.message.includes('does not exist')) {
        console.log('laboratorios table does not exist, returning empty array');
        return [];
      }
      throw error;
    }
  }

  // Laboratorios ordenes CRUD operations
  static async getLaboratoriosOrders(options: { doctorId?: string; role?: string } = {}): Promise<any[]> {
    try {
      let query = supabase
        .from('laboratorios_ordenes')
        .select('*')
        .order('creado_en', { ascending: false });

      // Doctor-scoped visibility
      if (options.role === 'doctor' && options.doctorId) {
        query = query.or(`doctor_id.is.null,doctor_id.eq.${options.doctorId}`);
      } else if (options.doctorId) {
        query = query.eq('doctor_id', options.doctorId);
      }

      const { data, error } = await query;

      if (error) {
        console.error('Error fetching laboratorios_ordenes:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          console.log('laboratorios_ordenes table does not exist, returning empty array');
          return [];
        }
        throw error;
      }

      return data || [];
    } catch (error) {
      console.error('Unexpected error fetching laboratorios_ordenes:', error);
      if (error instanceof Error && error.message.includes('does not exist')) {
        console.log('laboratorios_ordenes table does not exist, returning empty array');
        return [];
      }
      throw error;
    }
  }

  static async createLaboratoriosOrder(orderData: any, doctorId?: string) {
    try {
      const serviceSupabase = createServiceClient();
      const { data, error } = await serviceSupabase
        .from('laboratorios_ordenes')
        .insert([{
          paciente_id: orderData.paciente_id,
          laboratorio_id: orderData.laboratorio_id || null,
          nombre_trabajo: orderData.nombre_trabajo,
          laboratorio: orderData.laboratorio,
          color_guia: orderData.color_guia || null,
          fecha_envio: orderData.fecha_envio || new Date().toISOString(),
          fecha_entrega_estimada: orderData.fecha_entrega_estimada || null,
          estado: orderData.estado || 'Pendiente',
          notas: orderData.notas || null,
          doctor_id: doctorId || null,
          creado_en: new Date().toISOString(),
          actualizado_en: new Date().toISOString()
        }])
        .select();

      if (error) {
        console.error('Error creating laboratorio order:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          throw new Error('La tabla de laboratorios_ordenes no existe. Ejecuta la migración primero.');
        }
        throw error;
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error creating laboratorio order:', error);
      throw error;
    }
  }

  static async updateLaboratoriosOrder(id: string, updates: any, doctorId?: string, role?: string) {
    try {
      const serviceSupabase = createServiceClient();
      let query = serviceSupabase
        .from('laboratorios_ordenes')
        .update({
          ...updates,
          actualizado_en: new Date().toISOString()
        })
        .eq('id', id);

      // Doctor-scoped visibility: doctors can only update their own orders
      if (role === 'doctor' && doctorId) {
        query = query.or(`doctor_id.is.null,doctor_id.eq.${doctorId}`);
      }

      const { data, error } = await query.select();

      if (error) {
        console.error('Error updating laboratorio order:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          throw new Error('La tabla de laboratorios_ordenes no existe. Ejecuta la migración primero.');
        }
        throw error;
      }

      if (!data || data.length === 0) {
        throw new Error('Orden de laboratorio no encontrada');
      }

      return data[0];
    } catch (error) {
      console.error('Unexpected error updating laboratorio order:', error);
      throw error;
    }
  }

  static async deleteLaboratoriosOrder(id: string, doctorId?: string, role?: string) {
    try {
      const serviceSupabase = createServiceClient();
      let query = serviceSupabase
        .from('laboratorios_ordenes')
        .delete()
        .eq('id', id);

      // Doctor-scoped visibility: doctors can only delete their own orders
      if (role === 'doctor' && doctorId) {
        query = query.or(`doctor_id.is.null,doctor_id.eq.${doctorId}`);
      }

      const { error } = await query;

      if (error) {
        console.error('Error deleting laboratorio order:', error);
        if (error.code === 'PGRST116' || error.message.includes('does not exist')) {
          throw new Error('La tabla de laboratorios_ordenes no existe. Ejecuta la migración primero.');
        }
        throw error;
      }

      return true;
    } catch (error) {
      console.error('Unexpected error deleting laboratorio order:', error);
      throw error;
    }
  }
}
