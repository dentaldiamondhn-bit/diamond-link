-- Add column to track whether photo publication authorization is granted
-- on the consentimiento creation page. When false, the corresponding bullet
-- item is rendered struck-through and grayed out.
ALTER TABLE consentimientos
  ADD COLUMN IF NOT EXISTS fotografias_redes_sociales_autorizado boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN consentimientos.fotografias_redes_sociales_autorizado IS
  'Indica si el paciente autoriza la toma y publicación de fotografías en redes sociales. Cuando es falso, el texto se muestra tachado y gris.';
