import {
  formatClinicPhone,
  formatClinicPhoneLocal,
  getClinicAddress,
  getClinicName,
  replaceLegacyClinicName,
  type ClinicLocationDisplay,
} from '@/lib/clinicDisplay';

export type WhatsAppTemplateTipo = 'limpieza' | 'ortodoncia' | 'otro';

export const WHATSAPP_TEMPLATE_TIPOS: readonly WhatsAppTemplateTipo[] = ['limpieza', 'ortodoncia', 'otro'];

export const WHATSAPP_TEMPLATE_PLACEHOLDERS = [
  ['{{CLINIC_NAME}}', 'name'],
  ['{{CLINIC_PHONE}}', 'phone'],
  ['{{CLINIC_PHONE_LOCAL}}', 'localPhone'],
  ['{{CLINIC_ADDRESS}}', 'address'],
] as const;

const DEFAULT_TEMPLATE_SOURCES: Record<WhatsAppTemplateTipo, string> = {
  limpieza: `💎 ¡Hola! Somos {{CLINIC_NAME}} 🦷

¡Esperamos que estés muy bien! 🌞
Solo queríamos recordarte que ya toca tu limpieza dental 😉
Hacerla cada 6 meses ayuda a mantener tu sonrisa sana y brillante 😁✨

💎 También aprovecha tu 14vo con las siguientes promociones 💎😁✨:
*Limpieza mas 3 tapones en molares a 1,599lps*
*Limpieza al 2x1 a 900lps*
*3 tapones en molares a 999lps*

Agenda tu cita con nosotros:
📞 {{CLINIC_PHONE}}
📍 {{CLINIC_ADDRESS}}

¡Nos encantará verte pronto y cuidar tu sonrisa! 💙
{{CLINIC_NAME}} – Tu sonrisa, nuestra prioridad 😍`,

  ortodoncia: `💎 ¡Hola! Somos {{CLINIC_NAME}} 🦷

¡Esperamos que estés muy bien! 🌞
Es hora de tu revisión de ortodoncia 📋
Mantener tus aparatos o alineadores en óptimas condiciones es clave para una sonrisa perfecta 😁✨

Agenda tu cita de control con nosotros:
📞 {{CLINIC_PHONE}}
📍 {{CLINIC_ADDRESS}}

¡Nos encantará verte pronto! 💙
{{CLINIC_NAME}} – Tu sonrisa, nuestra prioridad 😍`,

  otro: `💎 ¡Hola! Somos {{CLINIC_NAME}} 🦷

¡Esperamos que estés muy bien! 🌞
Solo queríamos recordarte que es importante mantener tus controles al día 😁✨

Agenda tu cita con nosotros:
📞 {{CLINIC_PHONE}}
📍 {{CLINIC_ADDRESS}}

¡Nos encantará verte pronto! 💙
{{CLINIC_NAME}} – Tu sonrisa, nuestra prioridad 😍`,
};

function getLocationTemplateValues(location: ClinicLocationDisplay | null | undefined) {
  return {
    name: getClinicName(location),
    phone: formatClinicPhone(location),
    localPhone: formatClinicPhoneLocal(location),
    address: getClinicAddress(location),
  };
}

export function interpolateWhatsAppTemplate(
  text: string,
  location: ClinicLocationDisplay | null | undefined,
): string {
  if (!text) return text;
  const values = getLocationTemplateValues(location);
  let resolved = text;
  for (const [placeholder, key] of WHATSAPP_TEMPLATE_PLACEHOLDERS) {
    resolved = resolved.split(placeholder).join(values[key]);
  }
  return replaceLegacyClinicName(resolved, values.name);
}

export function encodeClinicTemplatePlaceholders(
  text: string,
  location: ClinicLocationDisplay | null | undefined,
): string {
  if (!text) return text;
  const values = getLocationTemplateValues(location);
  const replacements: Array<[string, string]> = [
    [values.address, '{{CLINIC_ADDRESS}}'],
    [values.phone, '{{CLINIC_PHONE}}'],
    [values.localPhone, '{{CLINIC_PHONE_LOCAL}}'],
    [values.name, '{{CLINIC_NAME}}'],
  ];
  let encoded = text;
  for (const [value, placeholder] of replacements) {
    if (!value) continue;
    encoded = encoded.split(value).join(placeholder);
  }
  return encoded;
}

export function buildDefaultWhatsAppTemplates(
  location: ClinicLocationDisplay | null | undefined,
): Record<WhatsAppTemplateTipo, string> {
  return {
    limpieza: interpolateWhatsAppTemplate(DEFAULT_TEMPLATE_SOURCES.limpieza, location),
    ortodoncia: interpolateWhatsAppTemplate(DEFAULT_TEMPLATE_SOURCES.ortodoncia, location),
    otro: interpolateWhatsAppTemplate(DEFAULT_TEMPLATE_SOURCES.otro, location),
  };
}
