export type GiftCertificateErrorCode =
  | 'invalid_token'
  | 'not_found'
  | 'treatment_not_found'
  | 'patient_not_found'
  | 'doctor_not_found'
  | 'invalid_state'
  | 'expired'
  | 'treatment_mismatch'
  | 'folio_exhausted'
  | 'conflict'
  | 'invalid_configuration';

export class GiftCertificateError extends Error {
  readonly code: GiftCertificateErrorCode;

  constructor(code: GiftCertificateErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'GiftCertificateError';
    this.code = code;
  }
}

const GENERIC_MESSAGE = 'No se pudo procesar la solicitud';
const PUBLIC_NOT_FOUND_MESSAGE = 'Tarjeta de regalo no encontrada';

const ADMIN_ERROR_MAP: Record<GiftCertificateErrorCode, { status: number; message: string }> = {
  invalid_token: { status: 400, message: 'Token de tarjeta de regalo inválido' },
  not_found: { status: 404, message: PUBLIC_NOT_FOUND_MESSAGE },
  treatment_not_found: { status: 404, message: 'Tratamiento no encontrado' },
  patient_not_found: { status: 404, message: 'Paciente no encontrado' },
  doctor_not_found: { status: 404, message: 'Doctor no encontrado' },
  invalid_state: { status: 409, message: 'El estado de la tarjeta no permite esta acción' },
  expired: { status: 410, message: 'La tarjeta de regalo ha vencido' },
  treatment_mismatch: { status: 409, message: 'La tarjeta de regalo no aplica para este tratamiento' },
  folio_exhausted: { status: 409, message: 'No quedan folios disponibles para este año' },
  conflict: { status: 409, message: 'Conflicto al procesar la tarjeta de regalo' },
  invalid_configuration: { status: 500, message: 'Configuración de tarjetas de regalo inválida' },
};

export function toGiftCertificateHttpError(
  error: unknown,
  publicLookup = false,
): { status: number; message: string } {
  if (error instanceof GiftCertificateError) {
    if (publicLookup) {
      if (
        error.code === 'invalid_token' ||
        error.code === 'not_found' ||
        error.code === 'patient_not_found' ||
        error.code === 'doctor_not_found'
      ) {
        return { status: 404, message: PUBLIC_NOT_FOUND_MESSAGE };
      }
      return { status: 500, message: GENERIC_MESSAGE };
    }
    return ADMIN_ERROR_MAP[error.code];
  }
  return { status: 500, message: GENERIC_MESSAGE };
}
