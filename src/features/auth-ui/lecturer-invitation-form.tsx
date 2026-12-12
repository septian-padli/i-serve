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
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import { getAuthCopy } from './auth-copy';
import { createLecturerInvitationSchema } from './schemas';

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
}: LecturerInvitationFormProps) {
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
    formatUtcTimestamp(expiresAt, locale),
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
