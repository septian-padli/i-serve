import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getCurrentIdentity } from '@/infrastructure/auth/guard';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from './locale';
import { WORKSPACE_PATH } from './workspace';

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
