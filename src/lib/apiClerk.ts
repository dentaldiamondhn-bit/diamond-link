import { auth, currentUser } from '@clerk/nextjs/server';
import { roleFromSessionClaims } from '@/lib/calendarAuth';
import {
  isAdminRole,
  resolveAdminGate,
  resolveEffectiveRole,
  unauthorizedResponse,
  forbiddenResponse,
} from '@/lib/apiSecurity';

export type SessionGateResult =
  | { ok: true; userId: string; role: string }
  | { ok: false; response: Response };

export async function requireSession(): Promise<SessionGateResult> {
  const session = (await auth().catch(() => null)) as {
    userId?: string | null;
    sessionClaims?: unknown;
  } | null;
  if (!session?.userId) return { ok: false, response: unauthorizedResponse() };

  const claimedRole = roleFromSessionClaims(session.sessionClaims);
  let role = claimedRole;
  if (!isAdminRole(role)) {
    // Session claims can be stale or omit the role entirely (JWT template
    // without public_metadata, or a token minted before a role change).
    // Fall back to the live Clerk user record — the same source the
    // client-side role hooks read — mirroring getCalendarSession's deep
    // check (656dbb63). Fail-closed: when neither source grants admin,
    // resolveAdminGate still denies.
    try {
      const user = await currentUser();
      role = resolveEffectiveRole(
        claimedRole,
        (user?.publicMetadata as { role?: unknown } | null)?.role,
      );
    } catch {
      // keep claim-derived role if the fetch fails
    }
  }
  return { ok: true, userId: session.userId, role };
}

/**
 * Fail-closed admin gate for API routes that touch Clerk's admin API.
 * Identity always comes from the Clerk session (`auth()`); a thrown or
 * missing session denies access, and only the exact 'admin' role passes.
 */
export async function requireAdmin(): Promise<SessionGateResult> {
  const session = await requireSession();
  if (!session.ok) return session;
  const decision = resolveAdminGate({
    userId: session.userId,
    role: session.role,
  });
  if (decision !== 'allow') {
    return {
      ok: false,
      response: decision === 'unauthorized' ? unauthorizedResponse() : forbiddenResponse(),
    };
  }
  return session;
}
