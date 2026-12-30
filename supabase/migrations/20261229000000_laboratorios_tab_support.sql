-- Migration: Create dedicated laboratorios catalog table + laboratorios_ordenes table
-- Date: 2026-12-29
-- Description:
-- 1. Removes es_laboratorio / laboratorio_nombre / costo_laboratorio from tratamientos (reverted)
-- 2. Creates a dedicated laboratorios catalog table for prosthetic/lab works
-- 3. Creates laboratorios_ordenes table linking to laboratorios catalog items
-- 4. Backfills Rehabilitación Oral rows from tratamientos into laboratorios
-- 5. Does NOT delete original tratamientos rows (historical joins with tratamientos_completados
--    and reports must remain intact)

-- Step 1: Revert any laboratorio columns from tratamientos (safety: drop if present)
ALTER TABLE public.tratamientos DROP COLUMN IF EXISTS es_laboratorio;
ALTER TABLE public.tratamientos DROP COLUMN IF EXISTS laboratorio_nombre;
ALTER TABLE public.tratamientos DROP COLUMN IF EXISTS costo_laboratorio;

-- Step 2: Create dedicated laboratorios catalog table
CREATE TABLE IF NOT EXISTS public.laboratorios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo TEXT,
  nombre TEXT NOT NULL,
  especialidad TEXT NOT NULL DEFAULT 'Rehabilitación Oral',
  laboratorio_nombre TEXT,
  precio NUMERIC(10,2) NOT NULL DEFAULT 0,
  costo_laboratorio NUMERIC(10,2) NOT NULL DEFAULT 0,
  moneda TEXT NOT NULL DEFAULT 'HNL',
  descripcion TEXT,
  veces_realizado INTEGER NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true,
  tratamiento_origen_id INTEGER REFERENCES public.tratamientos(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for search and filtering
CREATE INDEX IF NOT EXISTS idx_laboratorios_codigo ON public.laboratorios(codigo);
CREATE INDEX IF NOT EXISTS idx_laboratorios_nombre ON public.laboratorios(nombre);
CREATE INDEX IF NOT EXISTS idx_laboratorios_laboratorio_nombre ON public.laboratorios(laboratorio_nombre);
CREATE INDEX IF NOT EXISTS idx_laboratorios_activo ON public.laboratorios(activo);
CREATE INDEX IF NOT EXISTS idx_laboratorios_especialidad ON public.laboratorios(especialidad);
CREATE INDEX IF NOT EXISTS idx_laboratorios_tratamiento_origen_id ON public.laboratorios(tratamiento_origen_id);

-- Enable RLS
ALTER TABLE public.laboratorios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read laboratorios" ON public.laboratorios;
CREATE POLICY "Anyone can read laboratorios" ON public.laboratorios
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Authenticated can insert laboratorios" ON public.laboratorios;
CREATE POLICY "Authenticated can insert laboratorios" ON public.laboratorios
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Authenticated can update laboratorios" ON public.laboratorios;
CREATE POLICY "Authenticated can update laboratorios" ON public.laboratorios
  FOR UPDATE USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Authenticated can delete laboratorios" ON public.laboratorios;
CREATE POLICY "Authenticated can delete laboratorios" ON public.laboratorios
  FOR DELETE USING (auth.role() = 'authenticated');

-- Step 3: Create laboratorios_ordenes table (catalog FK now references laboratorios.id)
CREATE TABLE IF NOT EXISTS public.laboratorios_ordenes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id UUID NOT NULL,
  laboratorio_id UUID REFERENCES public.laboratorios(id) ON DELETE SET NULL,
  nombre_trabajo TEXT NOT NULL,
  laboratorio TEXT NOT NULL,
  color_guia TEXT,
  fecha_envio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_entrega_estimada TIMESTAMPTZ,
  estado TEXT NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente', 'Enviado', 'En Laboratorio', 'Listo para Prueba', 'Entregado', 'Ajuste')),
  notas TEXT,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_laboratorios_ordenes_paciente_id ON public.laboratorios_ordenes(paciente_id);
CREATE INDEX IF NOT EXISTS idx_laboratorios_ordenes_laboratorio_id ON public.laboratorios_ordenes(laboratorio_id);
CREATE INDEX IF NOT EXISTS idx_laboratorios_ordenes_estado ON public.laboratorios_ordenes(estado);
CREATE INDEX IF NOT EXISTS idx_laboratorios_ordenes_fecha_envio ON public.laboratorios_ordenes(fecha_envio);

-- Enable RLS
ALTER TABLE public.laboratorios_ordenes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read laboratorios_ordenes" ON public.laboratorios_ordenes;
CREATE POLICY "Anyone can read laboratorios_ordenes" ON public.laboratorios_ordenes
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Authenticated can insert laboratorios_ordenes" ON public.laboratorios_ordenes;
CREATE POLICY "Authenticated can insert laboratorios_ordenes" ON public.laboratorios_ordenes
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Authenticated can update laboratorios_ordenes" ON public.laboratorios_ordenes;
CREATE POLICY "Authenticated can update laboratorios_ordenes" ON public.laboratorios_ordenes
  FOR UPDATE USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Authenticated can delete laboratorios_ordenes" ON public.laboratorios_ordenes;
CREATE POLICY "Authenticated can delete laboratorios_ordenes" ON public.laboratorios_ordenes
  FOR DELETE USING (auth.role() = 'authenticated');

-- Step 4: Backfill Rehabilitación Oral rows from tratamientos into laboratorios
-- Copy codigo, nombre, especialidad, precio, moneda; link tratamiento_origen_id to original row
INSERT INTO public.laboratorios (
  codigo,
  nombre,
  especialidad,
  laboratorio_nombre,
  precio,
  costo_laboratorio,
  moneda,
  descripcion,
  veces_realizado,
  activo,
  tratamiento_origen_id,
  created_at,
  updated_at
)
SELECT
  t.codigo,
  t.nombre,
  t.especialidad,
  NULL,
  t.precio,
  0,
  t.moneda,
  t.notas,
  t.veces_realizado,
  t.activo,
  t.id,
  t.creado_en,
  t.actualizado_en
FROM public.tratamientos t
WHERE TRIM(LOWER(t.especialidad)) IN ('rehabilitación oral', 'rehabilitacion oral')
ON CONFLICT DO NOTHING;

-- Note: Original tratamientos rows are NOT deleted. They remain referenced by
-- tratamientos_completados foreign keys and reports. The UI will filter them out
-- of the Tratamientos tab by especialidad if desired.
