'use client';

import * as React from 'react';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import { getAuthCopy } from './auth-copy';
import { AuthUnavailablePanel } from './auth-unavailable-panel';
import { createRegisterSchema } from './schemas';
import type {
  AuthCapabilityAvailability,
  AuthSubmitResult,
  RegisterFormValues,
} from './types';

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
  inviteHref,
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
    <Card className={cn('w-full', className)}>
      <CardHeader className="space-y-2">
        <div>
          <Badge variant="secondary">{copy.register.accessBadge}</Badge>
        </div>
        {headingLevel === 'h1' ? (
          <h1 className="text-2xl font-bold tracking-tight text-card-foreground">
            {copy.register.title}
          </h1>
        ) : (
          <CardTitle className="text-2xl font-bold tracking-tight">
            {copy.register.title}
          </CardTitle>
        )}
        <CardDescription className="leading-relaxed">
          {copy.register.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <Alert variant="info">{copy.register.studentOnlyNotice}</Alert>

        {activeError ? (
          <div ref={errorBannerRef} tabIndex={-1} className="outline-none">
            <Alert variant="destructive" title={copy.register.errorBannerTitle}>
              {activeError}
            </Alert>
          </div>
        ) : null}

        <form
          noValidate
          onSubmit={handleSubmit(handleValidSubmit)}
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
            description={copy.register.passwordHelper}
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
          inviteHref={inviteHref}
          disabled={isBusy}
        />
      </CardContent>

      {loginHref ? (
        <CardFooter className="justify-between gap-2 text-sm">
          <span className="text-muted-foreground">
            {copy.register.hasAccountPrompt}
          </span>
          <Link
            href={loginHref}
            className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {copy.register.loginLinkLabel}
          </Link>
        </CardFooter>
      ) : null}
    </Card>
  );
}
