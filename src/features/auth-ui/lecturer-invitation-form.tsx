'use client';

import * as React from 'react';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Heading } from '@/components/ui/typography';
import { formatZonedTimestamp } from '@/features/dashboard/dashboard-shared';
import { getAuthCopy } from './auth-copy';
import { AuthUnavailablePanel } from './auth-unavailable-panel';
import { createLecturerInvitationSchema } from './schemas';
import type { AuthCapabilityAvailability } from './types';
import { DEFAULT_TIME_ZONE } from '@/lib/time-zone';

/**
 * Google continuation copy. Local to this form on purpose: the invitation copy
 * keys are shared and owned elsewhere, and only this screen describes creating
 * the account with Google before the invitation is accepted.
 */
const GOOGLE_INVITE_COPY: Record<
  UiLocale,
  { title: string; body: string; genericError: string }
> = {
  en: {
    title: 'Continue with Google',
    body: 'Use Google with the invited email address to sign in. The invitation is still accepted afterwards, so Lecturer access is never granted by the Google sign-up alone.',
    genericError:
      'Google sign-in could not start. Try again, or create the account with a password.',
  },
  id: {
    title: 'Lanjutkan dengan Google',
    body: 'Buat akun Mahasiswa dengan Google memakai alamat email yang diundang. Undangan tetap harus diterima setelah masuk, jadi akses Dosen tidak pernah diberikan hanya oleh pendaftaran Google.',
    genericError:
      'Masuk dengan Google belum dapat dimulai. Coba lagi, atau buat akun dengan kata sandi.',
  },
};
const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

export interface LecturerInvitationFormValues {
  name: string;
  password: string;
  confirmPassword: string;
}

export interface LecturerInvitationFormProps {
  locale?: UiLocale;
  /** Locked, prefilled invited email from a valid preview. */
  email: string;
  /** ISO timestamp of the invitation expiry. */
  expiresAt: string;
  onSubmit: (values: { name: string; password: string }) => Promise<void>;
  loginHref?: string;
  homeHref?: string;
  disabled?: boolean;
  headingLevel?: 'h1' | 'h2';
  className?: string;
  /** Google availability; the raw boolean also satisfies the older caller. */
  capabilities?: AuthCapabilityAvailability;
  googleOAuthAvailable?: boolean;
  /**
   * Starts the server-driven Google authorization for the invitation. The
   * invited email and the raw token stay out of the OAuth URL: the account is
   * created as a Student by the auth hook and promoted by invitation
   * acceptance, never by a separate Google registration endpoint.
   */
  onGoogleSignIn?: () => Promise<void>;
  /** Server message from a failed Google start, rendered beside the action. */
  googleError?: string | null;
}

/**
 * Direct Lecturer account creation for a valid invitation. The email comes
 * exclusively from the preview and is never editable; the panel owns the
 * request, its idempotency key and the final redirect.
 */
export function LecturerInvitationForm({
  locale = 'en',
  email,
  expiresAt,
  onSubmit,
  loginHref = '/login',
  homeHref,
  disabled = false,
  headingLevel = 'h1',
  className,
  capabilities,
  googleOAuthAvailable = false,
  onGoogleSignIn,
  googleError = null,
}: LecturerInvitationFormProps) {
  const googleCopy = GOOGLE_INVITE_COPY[locale];
  const googleAvailable =
    capabilities?.googleOAuthAvailable ?? googleOAuthAvailable;
  const copy = getAuthCopy(locale);
  const uiCopy = getUiCopy(locale);
  const schema = React.useMemo(
    () => createLecturerInvitationSchema(locale),
    [locale],
  );

  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const errorBannerRef = React.useRef<HTMLDivElement>(null);

  const nameId = React.useId();
  const emailId = React.useId();
  const passwordId = React.useId();
  const confirmId = React.useId();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LecturerInvitationFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', password: '', confirmPassword: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const isBusy = Boolean(disabled || isSubmitting);
  const expiryLine = copy.inviteRegistration.expiryLine(
    formatZonedTimestamp(expiresAt, locale, DEFAULT_TIME_ZONE),
  );

  React.useEffect(() => {
    if (submitError) {
      errorBannerRef.current?.focus();
    }
  }, [submitError]);

  const handleValidSubmit = async (values: LecturerInvitationFormValues) => {
    if (isBusy) {
      return;
    }
    setSubmitError(null);

    try {
      await onSubmit({ name: values.name.trim(), password: values.password });
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : copy.inviteRegistration.genericError;
      setSubmitError(message);
    }
  };

  return (
    <Card
      className={cn(
        'w-full rounded-2xl border-border bg-card shadow-none',
        className,
      )}
    >
      <CardHeader className="gap-2 p-5 sm:p-7">
        {headingLevel === 'h1' ? (
          <Heading as="h1" role="page" className={HEADING_CLASS_NAME}>
            {copy.inviteRegistration.title}
          </Heading>
        ) : (
          <CardTitle className={HEADING_CLASS_NAME}>
            {copy.inviteRegistration.title}
          </CardTitle>
        )}
        <CardDescription className="text-pretty text-base leading-relaxed">
          {copy.inviteRegistration.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5 px-5 pb-5 pt-0 sm:px-7 sm:pb-6">
        <Alert variant="info" title={copy.invite.validTitle}>
          <p>{expiryLine}</p>
          <p>{copy.inviteRegistration.lecturerAccessNote}</p>
        </Alert>

        {submitError ? (
          <div
            ref={errorBannerRef}
            tabIndex={-1}
            className="scroll-mt-6 outline-none"
          >
            <Alert
              variant="destructive"
              title={copy.inviteRegistration.errorTitle}
            >
              {submitError}
            </Alert>
          </div>
        ) : null}

        <form
          noValidate
          onSubmit={handleSubmit(handleValidSubmit)}
          aria-busy={isBusy || undefined}
          className="space-y-4"
        >
          <FormField
            id={nameId}
            label={copy.inviteRegistration.nameLabel}
            required
            requiredText={uiCopy.actions.requiredIndicator}
            error={errors.name?.message}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                {...register('name')}
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                autoFocus
                disabled={isBusy}
                placeholder={copy.inviteRegistration.namePlaceholder}
              />
            )}
          </FormField>

          <FormField
            id={emailId}
            label={copy.inviteRegistration.lockedEmailLabel}
            description={copy.inviteRegistration.lockedEmailNote}
          >
            {({ id, 'aria-describedby': describedBy }) => (
              <div className="relative flex items-center">
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-readonly={true}
                  type="email"
                  value={email}
                  readOnly
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="pr-11"
                />
                <LockKeyhole
                  className="pointer-events-none absolute right-3.5 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
            )}
          </FormField>

          <FormField
            id={passwordId}
            label={copy.common.passwordLabel}
            required
            requiredText={uiCopy.actions.requiredIndicator}
            description={
              errors.password?.message
                ? undefined
                : copy.inviteRegistration.passwordHelper
            }
            error={errors.password?.message}
          >
            {(fieldProps) => (
              <div className="relative flex items-center">
                <Input
                  {...fieldProps}
                  {...register('password')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  enterKeyHint="next"
                  disabled={isBusy}
                  className="pr-12"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isBusy}
                  aria-pressed={showPassword}
                  aria-label={
                    showPassword
                      ? copy.common.hidePassword
                      : copy.common.showPassword
                  }
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-0.5 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </Button>
              </div>
            )}
          </FormField>

          <FormField
            id={confirmId}
            label={copy.inviteRegistration.confirmLabel}
            required
            requiredText={uiCopy.actions.requiredIndicator}
            error={errors.confirmPassword?.message}
          >
            {(fieldProps) => (
              <div className="relative flex items-center">
                <Input
                  {...fieldProps}
                  {...register('confirmPassword')}
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  disabled={isBusy}
                  className="pr-12"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isBusy}
                  aria-pressed={showConfirmPassword}
                  aria-label={
                    showConfirmPassword
                      ? copy.common.hidePassword
                      : copy.common.showPassword
                  }
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-0.5 text-muted-foreground hover:text-foreground"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </Button>
              </div>
            )}
          </FormField>

          <Button
            type="submit"
            size="lg"
            loading={isBusy}
            loadingLabel={copy.inviteRegistration.submittingLabel}
            className="w-full"
          >
            {copy.inviteRegistration.submitLabel}
          </Button>
        </form>

        {googleAvailable && onGoogleSignIn ? (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-muted-foreground">
              {googleCopy.body}
            </p>
            <AuthUnavailablePanel
              locale={locale}
              mode="register"
              capabilities={{ googleOAuthAvailable: googleAvailable }}
              onGoogleSignIn={async () => {
                await onGoogleSignIn();
              }}
              disabled={isBusy}
            />
            {googleError ? (
              <Alert variant="destructive" title={googleCopy.title}>
                {googleError || googleCopy.genericError}
              </Alert>
            ) : null}
          </div>
        ) : null}

        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <Check
            className="mt-0.5 size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span>{copy.invite.gateNote}</span>
        </p>
      </CardContent>

      {loginHref || homeHref ? (
        <CardFooter className="justify-between gap-x-4 gap-y-1 border-t-0 px-5 pb-5 pt-0 sm:px-7 sm:pb-7">
          {loginHref ? (
            <Link
              href={loginHref}
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {copy.invite.returnToLogin}
            </Link>
          ) : null}
          {homeHref ? (
            <Link
              href={homeHref}
              className="inline-flex min-h-11 items-center text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {copy.invite.returnHome}
            </Link>
          ) : null}
        </CardFooter>
      ) : null}
    </Card>
  );
}
