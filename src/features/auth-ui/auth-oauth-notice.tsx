'use client';
import Link from 'next/link';
import type { UiLocale } from '@/lib/ui/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { getAuthCopy, type AuthCopy } from './auth-copy';

export interface AuthOAuthNoticeProps {
  locale: UiLocale;
  /** Value of the `error` query parameter from the OAuth callback. */
  code?: string | null;
  /** Show the notice only for an OAuth error landing (`?oauth=error`). */
  oauthError?: boolean;
  /** Collision-recovery link shown only for `account_not_linked`. */
  guidedLinkHref?: string;
  className?: string;
}
type NoticeKey = Exclude<keyof AuthCopy['oauth'], 'title' | 'startFailed'>;

/**
 * Provider codes are technical and can change between Better Auth releases, so
 * every unknown value collapses to one honest generic message. Raw codes are
 * never shown to the user.
 */
const ERROR_CODE_MAP: Record<string, NoticeKey> = {
  account_not_linked: 'accountNotLinked',
  email_not_verified: 'emailNotVerified',
  access_denied: 'accessDenied',
  invalid_state: 'invalidRequest',
  invalid_code: 'invalidRequest',
  invalid_request: 'invalidRequest',
  unable_to_get_user_info: 'profileUnavailable',
  signup_disabled: 'signupDisabled',
  account_already_linked_to_different_user: 'linkedToDifferentUser',
  email_does_not_match: 'emailMismatch',
  no_code: 'missingCode',
};

function resolveNoticeKey(code: string | null | undefined): NoticeKey {
  if (!code) return 'generic';
  const normalized = code.trim().toLowerCase();
  return ERROR_CODE_MAP[normalized] ?? 'generic';
}

/**
 * Security-honest, localized explanation of an interrupted Google sign-in.
 * Rendered above the sign-in form. No raw provider code reaches the user.
 */
export function AuthOAuthNotice({
  locale,
  code = null,
  oauthError = false,
  guidedLinkHref,
  className,
}: AuthOAuthNoticeProps) {
  const hasCode = Boolean(code && code.trim().length > 0);
  if (!oauthError && !hasCode) return null;

  const copy = getAuthCopy(locale);
  const key = resolveNoticeKey(code);
  const body = copy.oauth[key];
  const showGuidedLink = key === 'accountNotLinked' && Boolean(guidedLinkHref);

  return (
    <div className={className}>
      <Alert variant="destructive" title={copy.oauth.title}>
        {body}
      </Alert>
      {showGuidedLink ? (
        <Button asChild variant="outline" size="sm" className="mt-3">
          <Link href={guidedLinkHref as string}>
            {copy.oauth.accountNotLinkedAction}
          </Link>
        </Button>
      ) : null}
    </div>
  );
}
