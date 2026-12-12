import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getCurrentIdentity } from '@/infrastructure/auth/guard';
import { INVITATION_CONTINUATION_COOKIE } from '@/features/invitations/continuation';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from './locale';
import { WORKSPACE_PATH } from './workspace';

/** Read-only cookie view needed to detect an invitation continuation. */
type CookieReader = { has(name: string): boolean };

/**
 * Whether the request carries the opaque invitation continuation cookie. Only
 * presence is checked; the HttpOnly value is never read or forwarded here.
 */
export function hasInvitationContinuation(cookieStore: CookieReader): boolean {
  return cookieStore.has(INVITATION_CONTINUATION_COOKIE);
}

/**
 * Locale-aware workspace link for a signed-in visitor, or null while anonymous.
 * Only an active, provisioned session counts as signed in.
 */
export async function resolveWorkspaceHref(
  fallbackLocale: UiLocale,
): Promise<string | null> {
  const result = await getCurrentIdentity(await headers());
  if (!result.ok) return null;
  const { profile } = result.identity;
  return localeHref(
    WORKSPACE_PATH[profile.role],
    profile.preferredLocale ?? fallbackLocale,
  );
}

/** Auth screens close for a signed-in visitor; send them to their workspace. */
export async function redirectSignedInVisitor(
  fallbackLocale: UiLocale,
): Promise<void> {
  const href = await resolveWorkspaceHref(fallbackLocale);
  if (href) redirect(href);
}

/**
 * A signed-in visitor holding an invitation continuation resumes the flow at
 * the locale-aware invite page instead of their workspace. The only possible
 * destination here is `/invite`; anonymous visitors are left on the auth page.
 */
export async function redirectSignedInInvitationVisitor(
  locale: UiLocale,
): Promise<void> {
  const workspaceHref = await resolveWorkspaceHref(locale);
  if (workspaceHref) redirect(localeHref('/invite', locale));
}
