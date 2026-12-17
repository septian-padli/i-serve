'use client';

import { Heading } from '@/components/ui/typography';
import * as React from 'react';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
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
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { getAuthCopy } from './auth-copy';
import { AuthUnavailablePanel } from './auth-unavailable-panel';
import { createLoginSchema } from './schemas';
import type {
  AuthCapabilityAvailability,
  AuthSubmitResult,
  LoginFormValues,
} from './types';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

export interface LoginFormProps {
  locale?: UiLocale;
  onSubmit: (
    values: LoginFormValues,
  ) => Promise<AuthSubmitResult<'email' | 'password'>>;
  onSuccess?: (redirectTo?: string) => void;
  pending?: boolean;
  serverError?: string | null;
  registerHref?: string;
  forgotPasswordHref?: string;
  inviteHref?: string;
  capabilities?: AuthCapabilityAvailability;
  onGoogleSignIn?: () => Promise<AuthSubmitResult<never>>;
  /** Localized OAuth result notice rendered above the form (no raw codes). */
  oauthNotice?: React.ReactNode;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

export function LoginForm({
  locale = 'en',
  onSubmit,
  onSuccess,
  pending = false,
  serverError = null,
  registerHref = '/register',
  forgotPasswordHref,
  capabilities,
  onGoogleSignIn,
  oauthNotice,
  headingLevel = 'h1',
  className,
}: LoginFormProps) {
  const copy = getAuthCopy(locale);
  const uiCopy = getUiCopy(locale);
  const schema = React.useMemo(() => createLoginSchema(locale), [locale]);

  const [showPassword, setShowPassword] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const errorBannerRef = React.useRef<HTMLDivElement>(null);

  const emailId = React.useId();
  const passwordId = React.useId();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: '',
      password: '',
    },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const isBusy = Boolean(pending || isSubmitting);
  const activeError = submitError ?? serverError;

  React.useEffect(() => {
    if (activeError) {
      errorBannerRef.current?.focus();
    }
  }, [activeError]);

  const handleValidSubmit = async (values: LoginFormValues) => {
    if (isBusy) {
      return;
    }
    setSubmitError(null);

    try {
      const result = await onSubmit({
        email: values.email.trim(),
        password: values.password,
      });

      if (result && !result.ok) {
        if (result.fieldErrors?.email) {
          setError('email', {
            type: 'server',
            message: result.fieldErrors.email,
          });
        }
        if (result.fieldErrors?.password) {
          setError('password', {
            type: 'server',
            message: result.fieldErrors.password,
          });
        }
        setSubmitError(result.error);
        return;
      }

      const redirectTarget =
        result && 'redirectTo' in result ? result.redirectTo : undefined;
      onSuccess?.(redirectTarget);
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : copy.common.unexpectedError;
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
      <CardHeader className="gap-2 p-5 sm:p-7 lg:p-6 lg:pb-4">
        {headingLevel === 'h1' ? (
          <Heading as="h1" role="page" className={HEADING_CLASS_NAME}>
            {copy.login.title}
          </Heading>
        ) : (
          <CardTitle className={HEADING_CLASS_NAME}>
            {copy.login.title}
          </CardTitle>
        )}
        <CardDescription className="text-pretty text-base leading-relaxed">
          {copy.login.description}
        </CardDescription>
      </CardHeader>

      <CardContent
        className={cn(
          'space-y-4 px-5 pt-0 sm:px-7 lg:space-y-3 lg:px-6',
          registerHref ? 'pb-3 sm:pb-5 lg:pb-4' : 'pb-5 sm:pb-7 lg:pb-6',
        )}
      >
        {activeError ? (
          <div
            ref={errorBannerRef}
            tabIndex={-1}
            className="scroll-mt-6 outline-none"
          >
            <Alert variant="destructive" title={copy.login.errorBannerTitle}>
              {activeError}
            </Alert>
          </div>
        ) : null}

        <form
          noValidate
          onSubmit={handleSubmit(handleValidSubmit)}
          aria-busy={isBusy || undefined}
        >
          {oauthNotice ? (
            <div className="scroll-mt-6">{oauthNotice}</div>
          ) : null}

          <FormField
            id={emailId}
            label={copy.common.emailLabel}
            required
            requiredText={uiCopy.actions.requiredIndicator}
            error={errors.email?.message}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                {...register('email')}
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                autoFocus
                disabled={isBusy}
                placeholder={copy.common.emailPlaceholder}
              />
            )}
          </FormField>

          <div>
            <FormField
              id={passwordId}
              label={copy.common.passwordLabel}
              required
              requiredText={uiCopy.actions.requiredIndicator}
              error={errors.password?.message}
            >
              {(fieldProps) => (
                <div className="relative flex items-center">
                  <Input
                    {...fieldProps}
                    {...register('password')}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    enterKeyHint="done"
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

            {forgotPasswordHref ? (
              <div className="mt-2 flex justify-end lg:mt-1">
                <Link
                  href={forgotPasswordHref}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {copy.common.passwordResetAction}
                </Link>
              </div>
            ) : null}

            <Button
              type="submit"
              size="lg"
              loading={isBusy}
              loadingLabel={copy.login.submittingLabel}
              className={cn('w-full', forgotPasswordHref ? 'mt-2' : 'mt-4')}
            >
              {copy.login.submitLabel}
            </Button>
          </div>
        </form>

        <AuthUnavailablePanel
          locale={locale}
          mode="login"
          capabilities={capabilities}
          onGoogleSignIn={onGoogleSignIn}
          disabled={isBusy}
        />

        {registerHref ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-1 text-sm">
            <span className="text-muted-foreground">
              {copy.login.noAccountPrompt}
            </span>
            <Link
              href={registerHref}
              className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {copy.login.registerLinkLabel}
            </Link>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
