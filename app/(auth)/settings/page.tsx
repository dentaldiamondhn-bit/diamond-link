import { redirect } from 'next/navigation';

/**
 * Alias route: /settings redirects to /configuracion so both URLs work.
 */
export default function SettingsPage() {
  redirect('/configuracion');
}
