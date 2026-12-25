'use client';

import { Heading } from '@/components/ui/typography';
import * as React from 'react';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Info } from 'lucide-react';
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
import { createRegisterSchema } from './schemas';
import type {
  AuthCapabilityAvailability,
  AuthSubmitResult,
  RegisterFormValues,
} from './types';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

export interface RegisterFormProps {
  locale?: UiLocale;
  onSubmit: (
    values: RegisterFormValues,
  ) => Promise<AuthSubmitResult<'name' | 'email' | 'password'>>;
  onSuccess?: (redirectTo?: string) => void;
  pending?: boolean;
  serverError?: string | null;
  loginHref?: string;
  inviteHref?: string;
  capabilities?: AuthCapabilityAvailability;
  onGoogleSignIn?: () => Promise<AuthSubmitResult<never>>;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

export function RegisterForm({
  locale = 'en',
  onSubmit,
  onSuccess,
  pending = false,
  serverError = null,
  loginHref = '/login',
  capabilities,
  onGoogleSignIn,
  headingLevel = 'h1',
  className,
}: RegisterFormProps) {
  const copy = getAuthCopy(locale);
  const uiCopy = getUiCopy(locale);
  const schema = React.useMemo(() => createRegisterSchema(locale), [locale]);

  const [showPassword, setShowPassword] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const errorBannerRef = React.useRef<HTMLDivElement>(null);

  const nameId = React.useId();
  const emailId = React.useId();
  const passwordId = React.useId();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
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

  const handleValidSubmit = async (values: RegisterFormValues) => {
    if (isBusy) {
      return;
    }
    setSubmitError(null);

    try {
      const result = await onSubmit({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      });

      if (result && !result.ok) {
        if (result.fieldErrors?.name) {
          setError('name', {
            type: 'server',
            message: result.fieldErrors.name,
          });
        }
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
      <CardHeader className="gap-2 p-5 sm:p-7">
        {headingLevel === 'h1' ? (
          <Heading as="h1" role="page" className={HEADING_CLASS_NAME}>
            {copy.register.title}
          </Heading>
        ) : (
          <CardTitle className={HEADING_CLASS_NAME}>
            {copy.register.title}
          </CardTitle>
        )}
        <CardDescription className="text-pretty text-base leading-relaxed">
          {copy.register.description}
        </CardDescription>
      </CardHeader>

      <CardContent
        className={cn(
          'space-y-4 px-5 pt-0 sm:px-7',
          loginHref ? 'pb-3 sm:pb-5' : 'pb-5 sm:pb-7',
        )}
      >
        <div className="flex items-start gap-2.5">
          <Info
            className="mt-0.5 size-4 shrink-0 text-secondary"
            aria-hidden="true"
          />
          <p className="text-sm leading-relaxed text-muted-foreground">
            {copy.register.studentOnlyNotice}
          </p>
        </div>

        {activeError ? (
          <div
            ref={errorBannerRef}
            tabIndex={-1}
            className="scroll-mt-6 outline-none"
          >
            <Alert variant="destructive" title={copy.register.errorBannerTitle}>
              {activeError}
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
            label={copy.register.nameLabel}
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
                placeholder={copy.register.namePlaceholder}
              />
            )}
          </FormField>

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
                disabled={isBusy}
                placeholder={copy.common.emailPlaceholder}
              />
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
                : copy.register.passwordHelper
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

          <p className="text-sm leading-relaxed text-muted-foreground">
            {copy.register.consentNotice}{' '}
            <Link
              href={`/privacy?locale=${locale}`}
              className="font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {copy.register.privacyLinkLabel}
            </Link>
            .
          </p>

          <Button
            type="submit"
            size="lg"
            loading={isBusy}
            loadingLabel={copy.register.submittingLabel}
            className="w-full"
          >
            {copy.register.submitLabel}
          </Button>
        </form>

        <AuthUnavailablePanel
          locale={locale}
          mode="register"
          capabilities={capabilities}
          onGoogleSignIn={onGoogleSignIn}
          disabled={isBusy}
        />

        {loginHref ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-1 text-sm">
            <span className="text-muted-foreground">
              {copy.register.hasAccountPrompt}
            </span>
            <Link
              href={loginHref}
              className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {copy.register.loginLinkLabel}
            </Link>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
