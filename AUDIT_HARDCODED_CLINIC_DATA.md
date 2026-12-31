# Audit: Hardcoded Clinic Data in Diamond Link

> Generated: 2026-12-30  
> Scope: All references to clinic name, address, phone, RTN, logos, and clinician info that should be dynamic via `user_preferences.active_location_id` → `clinic_locations` and `user_preferences` clinical profile.

---

## Summary

| Category | Files Affected | Primary Fix |
|----------|----------------|-------------|
| Clinic Name | 30+ | `location.name` |
| Address | 20+ | `location.address` |
| Phone | 25+ | `location.phone_country` + `location.phone_number` |
| RTN/Fiscal | 2 (already dynamic in UI) | `location.rtn` |
| Logos | 30+ | `location.logo_url` / `location.logo_dark_url` |
| Clinician Profile | 10+ | `user_preferences.professional_title`, `license_number`, `signature_url` |

---

## 1. Clinic Name: `Clínica Dental Diamond` / `Clinica Dental Diamond`

| File | Line(s) | Context |
|------|---------|---------|
| `tests/giftCertificatePresentation.test.ts` | 93 | WhatsApp message text |
| `tests/exportStudio.test.ts` | 270, 275, 315, 333, 370, 423, 464 | Test assertions |
| `src/calendario/birthdayTemplates.ts` | 41, 58 | Birthday message templates |
| `src/services/exportService.ts` | 918, 949 | PDF footer, template replacement |
| `src/lib/giftCertificates/presentation.ts` | 90 | WhatsApp share message |
| `src/lib/giftCertificates/constants.ts` | 18 | `GIFT_CERTIFICATE_FOOTER` constant |
| `src/lib/reports/exportStudio.ts` | 652, 659, 695, 724 | HTML title, `<h1>`, tagline, audit line |
| `src/lib/contacts/vcard.ts` | 260 | vCard greeting |
| `src/lib/contacts/dav-auth.ts` | 8 | `CLINIC_NAME` constant |
| `src/lib/utils/exportReportToExcel.ts` | 58, 93, 125 | Excel header, brand title, audit line |
| `app/verificar/gift/[token]/page.tsx` | 11 | Page metadata title |
| `app/verificar/gift/terminos/page.tsx` | 5, 7, 91, 117 | Metadata, content, footer |
| `app/terms/page.tsx` | 17, 35, 41, 47, 72 | Terms content, footer |
| `app/privacy/page.tsx` | 11, 69 | Privacy address, footer |
| `app/(auth)/presupuestos/page.tsx` | 1020, 1080, 1090 | Share message, title |
| `app/(auth)/patient-follow-up/page.tsx` | 48, 64, 66, 77, 79, 89 | WhatsApp templates |
| `app/(auth)/consentimientos/[id]/page.tsx` | 386, 453 | Logo alt, clinic name span |
| `app/(auth)/consentimientos/[id]/preview/page.tsx` | 229, 265, 423 | Template replacement, logo alt |
| `app/(auth)/patient-preview/[id]/page.tsx` | 587, 648, 656, 734, 1583, 2126 | Share, template, footer |
| `utils/consentTemplates.ts` | 19, 28, 39, 48 | Consent form text |
| `app/api/whatsapp-templates/route.ts` | 20, 36, 38, 49, 51, 61 | WhatsApp templates |
| `app/api/download-consentimiento/route.ts` | 39 | Logo alt in PDF |
| `components/calendar-new/EventDetailDrawer.tsx` | 84 | Birthday message |
| `components/reports/ExportStudioPreview.tsx` | 148, 155, 216 | Preview title, logo alt, audit line |
| `components/reports/ExportReportStudioModal.tsx` | 471, 549, 609 | Audit line, title |
| `components/gift-certificates/PublicGiftCertificateCard.tsx` | 41, 46 | Logo alt |

---

## 2. Address: `Bo. Guamilito`, `6 calle`, `9 y 10 ave`, `San Pedro Sula`

| File | Line(s) | Context |
|------|---------|---------|
| `tests/exportStudio.test.ts` | 277, 380 | Test assertions |
| `src/services/exportService.ts` | 919, 946 | PDF address, date line |
| `src/lib/giftCertificates/constants.ts` | 18 | Footer constant |
| `src/lib/reports/exportStudio.ts` | 696 | Tagline |
| `src/lib/utils/exportReportToExcel.ts` | 94 | Brand location |
| `app/verificar/gift/terminos/page.tsx` | 7, 91, 117 | Content, footer |
| `app/terms/page.tsx` | 59 | Jurisdiction clause |
| `app/privacy/page.tsx` | 11 | Full address |
| `app/(auth)/patient-follow-up/page.tsx` | 61, 74, 86 | Address in templates |
| `app/(auth)/presupuestos/page.tsx` | 1057 | Address in share |
| `app/(auth)/consentimientos/[id]/page.tsx` | 438 | Date location |
| `app/(auth)/consentimientos/[id]/preview/page.tsx` | 226 | Date location |
| `app/api/whatsapp-templates/route.ts` | 33, 46, 58 | Address in templates |
| `app/(auth)/patient-preview/[id]/page.tsx` | 624, 731, 2128 | Address in share, template |
| `components/reports/ExportStudioPreview.tsx` | 149 | Location tagline |

---

## 3. Phone: `9498-5346`, `+504`

| File | Line(s) | Context |
|------|---------|---------|
| `src/services/exportService.ts` | 918 | PDF footer |
| `src/lib/reports/exportStudio.ts` | 700 | Contact line |
| `src/lib/utils/exportReportToExcel.ts` | 94 | Brand location |
| `src/lib/giftCertificates/constants.ts` | 12, 19 | Legal copy, contact constant |
| `app/verificar/gift/terminos/page.tsx` | 36, 119, 124 | WhatsApp link, phone display |
| `app/(auth)/patient-follow-up/page.tsx` | 60, 73, 85 | Phone in templates |
| `app/(auth)/presupuestos/page.tsx` | 1021, 1137, 1150, 1152 | Share, WhatsApp links |
| `app/(auth)/patient-preview/[id]/page.tsx` | 588, 677, 2126 | Share, WhatsApp, footer |
| `app/api/whatsapp-templates/route.ts` | 32, 45, 57 | Phone in templates |
| `components/gift-certificates/PublicGiftCertificateCard.tsx` | 111, 168 | WhatsApp link, legal copy |
| `components/reports/ExportStudioPreview.tsx` | 160 | Phone display |

---

## 4. RTN / Fiscal Info

| File | Line(s) | Status |
|------|---------|--------|
| `components/settings/ClinicaLocationForm.tsx` | 160 | ✓ Form input (already dynamic) |
| `components/settings/ClinicaSucursales.tsx` | 241 | ✓ Display (already reads from DB) |

---

## 5. Logos: `/Logo.svg` and hardcoded paths

### App Branding (KEEP AS-IS - not clinic-specific)
| File | Line(s) | Context |
|------|---------|---------|
| `public/sw-precache.json` | 36 | Service worker precache |
| `app/layout.tsx` | 20, 21, 22, 62, 63, 64, 72 | App icons, manifest, loading |
| `src/chat/components/ChatLayout.tsx` | 143, 144 | Notification icon/badge |
| `components/UnifiedSidebar.tsx` | 90 | Sidebar logo |
| `components/notifications/NotificationTester.tsx` | 42, 43 | Test notification icons |
| `components/notifications/BrowserNotifications.tsx` | 67, 68 | Push notification icons |
| `hooks/useNotificationListener.ts` | 86, 87 | Notification icons |
| `app/sign-in/[[...sign-in]]/page.tsx` | 56, 111 | Sign-in page branding |

### Clinic-Specific Logos (MUST BE DYNAMIC)
| File | Line(s) | Context |
|------|---------|---------|
| `tests/giftCertificatePresentation.test.ts` | 59 | Test mock |
| `src/services/pdfAssets.ts` | 107 | PDF logo fetch |
| `src/lib/giftCertificates/presentation.ts` | 14 | `GIFT_CERTIFICATE_LOGO_URL` constant |
| `src/lib/giftCertificates/canvasRenderer.ts` | 24 | Canvas logo load |
| `src/lib/reports/exportChartImages.ts` | 766 | Chart images logo |
| `app/api/download-consentimiento/route.ts` | 39 | PDF logo |
| `app/verificar/gift/terminos/page.tsx` | 81 | Page logo |
| `app/(auth)/consentimientos/[id]/page.tsx` | 385 | Preview logo |
| `app/(auth)/consentimientos/[id]/preview/page.tsx` | 265, 422 | Preview/print logo |
| `app/(auth)/patient-preview/[id]/page.tsx` | 1582 | Preview logo |
| `components/gift-certificates/PublicGiftCertificateCard.tsx` | 45 | Certificate logo |

---

## 6. Clinician Profile (from `user_preferences`)

| Fields | Where Used |
|--------|------------|
| `professional_title` | Consent forms, prescriptions, reports, signatures |
| `license_number` | Consent forms, prescriptions, professional identification |
| `signature_url` | Consent forms, prescriptions, PDF signatures |

**Files needing integration:**
- `app/(auth)/consentimientos/[id]/page.tsx` & `/preview/page.tsx`
- `app/(auth)/patient-preview/[id]/page.tsx`
- `src/services/exportService.ts` (PDF generation)
- `src/lib/giftCertificates/canvasRenderer.ts` (certificate signatures)
- `app/api/download-consentimiento/route.ts`

---

## Implementation Plan

### New Files to Create

1. **`hooks/useActiveClinicLocation.ts`** — Client hook
   - Reads `active_location_id` from `useUserPreferences()`
   - Fetches location from `/api/clinic-locations` (cached)
   - Falls back to first active location
   - Returns `{ location, loading, error }`

2. **`lib/server/clinicLocation.ts`** — Server helper
   - `getActiveClinicLocationForUser(userId: string): Promise<ClinicLocation | null>`
   - Reads `user_preferences.active_location_id`
   - Queries `clinic_locations` with service role
   - Falls back to first `is_active: true` location

3. **`lib/clinicDisplay.ts`** — Display utilities
   - `formatClinicPhone(location)` → `"+504 9498-5346"`
   - `getClinicLogo(location, theme?: 'light' | 'dark')` → `logo_url` or `logo_dark_url`
   - `getClinicAddress(location)` → full formatted address
   - `getClinicFooter(location)` → `"Name · Address · Phone"`

### Files to Modify (Priority Order)

#### High — Public/Export/Print Surfaces
- `app/verificar/gift/[token]/page.tsx` — Server component, use server helper
- `app/verificar/gift/terminos/page.tsx` — Server component
- `app/api/download-consentimiento/route.ts` — API route
- `src/services/exportService.ts` — PDF generation
- `src/lib/reports/exportStudio.ts` — HTML/PDF reports
- `src/lib/giftCertificates/presentation.ts` — Certificate sharing
- `src/lib/giftCertificates/canvasRenderer.ts` — Certificate canvas
- `src/lib/giftCertificates/constants.ts` — Remove constants, use dynamic getters

#### Medium — Patient-Facing Pages
- `app/(auth)/patient-preview/[id]/page.tsx` — Use `useActiveClinicLocation()`
- `app/(auth)/presupuestos/page.tsx` — Use hook
- `app/(auth)/consentimientos/[id]/page.tsx` & `/preview/page.tsx` — Use hook + clinician profile
- `app/(auth)/patient-follow-up/page.tsx` — Use hook
- `components/gift-certificates/PublicGiftCertificateCard.tsx` — Accept location prop

#### Low — Admin/Internal/Tests
- `components/reports/ExportStudioPreview.tsx` — Accept location prop
- `components/reports/ExportReportStudioModal.tsx` — Accept location prop
- `utils/consentTemplates.ts` — Accept location/clinician params
- `app/api/whatsapp-templates/route.ts` — Use server helper
- Test files — Update mocks to use dynamic data

---

## Fallback Strategy

```typescript
// Never render undefined — always provide graceful fallbacks
const safeLocation = location ?? getDefaultActiveLocation();
const safeName = safeLocation?.name ?? 'Clínica Dental Diamond';
const safeAddress = safeLocation?.address ?? 'San Pedro Sula, Honduras';
const safePhone = formatClinicPhone(safeLocation) ?? '+504 9498-5346';
const safeLogo = getClinicLogo(safeLocation, theme) ?? '/Logo.svg';
const safeRTN = safeLocation?.rtn ?? '';
```

---

## Database Context

```sql
-- clinic_locations (already exists)
id, name, address, phone_country, phone_number, 
logo_url, logo_dark_url, cubicles, business_hours, 
rtn, is_active, created_at, updated_at

-- user_preferences (already has these columns)
active_location_id uuid REFERENCES clinic_locations(id) ON DELETE SET NULL,
professional_title text,
license_number text,
signature_url text
```

---

## Next Steps

1. Create the three new helper files
2. Wire high-priority export/print/public routes first
3. Wire patient-facing pages
4. Update tests to mock dynamic data
5. Verify no layout regressions
6. Leave all changes uncommitted for review