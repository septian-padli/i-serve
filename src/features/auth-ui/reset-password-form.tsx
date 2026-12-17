'use client';

import { Heading } from '@/components/ui/typography';
import * as React from 'react';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Eye, EyeOff, Link2Off } from 'lucide-react';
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
import { getAuthCopy } from './auth-copy';
import { createResetSchema, type ResetFormValues } from './schemas';
import { classifyAuthLinkToken } from './token-state';
import type { AuthSubmitResult } from './types';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

export interface ResetPasswordFormProps {
  locale?: UiLocale;
  token?: string | null;
  onSubmit: (
    values: ResetFormValues,
  ) => Promise<AuthSubmitResult<'password' | 'confirmPassword'>>;
  loginHref?: string;
  forgotPasswordHref?: string;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

type ResetOutcome =
  | { kind: 'success' }
  | {
      kind: 'error';
      message: string;
      code: 'INVALID_TOKEN' | 'COOLDOWN' | 'TECHNICAL';
    };

export function ResetPasswordForm({
  locale = 'en',
  token = null,
  onSubmit,
  loginHref = '/login',
  forgotPasswordHref = '/forgot-password',
  headingLevel = 'h1',
  className,
}: ResetPasswordFormProps) {
  const copy = getAuthCopy(locale);
  const uiCopy = getUiCopy(locale);
  const tokenState = classifyAuthLinkToken(token);
  const schema = React.useMemo(() => createResetSchema(locale), [locale]);

  const resultRef = React.useRef<HTMLDivElement>(null);
  const [outcome, setOutcome] = React.useState<ResetOutcome | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);
  const passwordId = React.useId();
  const confirmId = React.useId();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirmPassword: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  React.useEffect(() => {
    if (outcome) {
      resultRef.current?.focus();
    }
  }, [outcome]);

  const handleValidSubmit = async (values: ResetFormValues) => {
    if (isSubmitting) {
      return;
    }
    setOutcome(null);

    try {
      const result = await onSubmit({
        password: values.password,
        confirmPassword: values.confirmPassword,
      });

      if (result && !result.ok) {
        if (result.fieldErrors?.password) {
          setError('password', {
            type: 'server',
            message: result.fieldErrors.password,
          });
        }
        if (result.fieldErrors?.confirmPassword) {
          setError('confirmPassword', {
            type: 'server',
            message: result.fieldErrors.confirmPassword,
          });
        }
        setOutcome({
          kind: 'error',
          message: result.error,
          code: result.errorCode ?? 'TECHNICAL',
        });
        return;
      }

      setOutcome({ kind: 'success' });
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : copy.common.unexpectedError;
      setOutcome({ kind: 'error', message, code: 'TECHNICAL' });
    }
  };

  const succeeded = outcome?.kind === 'success';
  const formAvailable = tokenState === 'unverifiable' && !succeeded;
  const linkState =
    tokenState === 'missing'
      ? { title: copy.reset.missingTitle, body: copy.reset.missingBody }
      : tokenState === 'malformed'
        ? { title: copy.reset.malformedTitle, body: copy.reset.malformedBody }
        : null;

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
            {copy.reset.title}
          </Heading>
        ) : (
          <CardTitle className={HEADING_CLASS_NAME}>
            {copy.reset.title}
          </CardTitle>
        )}
        <CardDescription className="text-pretty text-base leading-relaxed">
          {copy.reset.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6 px-5 pb-5 pt-0 sm:px-7 sm:pb-6">
        {linkState ? (
          <Alert variant="warning" title={linkState.title}>
            {linkState.body}
          </Alert>
        ) : null}

        {outcome ? (
          <div
            ref={resultRef}
            tabIndex={-1}
            className="scroll-mt-6 outline-none"
          >
            {outcome.kind === 'success' ? (
              <Alert variant="success" title={copy.reset.successTitle}>
                {copy.reset.successBody}
              </Alert>
            ) : outcome.code === 'INVALID_TOKEN' ? (
              <Alert variant="destructive" title={copy.reset.invalidTitle}>
                {copy.reset.invalidBody}
              </Alert>
            ) : outcome.code === 'COOLDOWN' ? (
              <Alert variant="warning" title={copy.common.cooldownTitle}>
                {copy.common.cooldownBody}
              </Alert>
            ) : (
              <Alert variant="destructive" title={copy.reset.errorTitle}>
                {outcome.message}
              </Alert>
            )}
          </div>
        ) : null}

        {formAvailable ? (
          <form
            noValidate
            onSubmit={handleSubmit(handleValidSubmit)}
            aria-busy={isSubmitting || undefined}
            className="space-y-5"
          >
            <FormField
              id={passwordId}
              label={copy.reset.passwordLabel}
              required
              requiredText={uiCopy.actions.requiredIndicator}
              description={copy.reset.passwordHelper}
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
                    autoFocus
                    disabled={isSubmitting}
                    className="pr-12"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={isSubmitting}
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
              label={copy.reset.confirmLabel}
              required
              requiredText={uiCopy.actions.requiredIndicator}
              error={errors.confirmPassword?.message}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  {...register('confirmPassword')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  disabled={isSubmitting}
                />
              )}
            </FormField>

            <Button
              type="submit"
              size="lg"
              loading={isSubmitting}
              loadingLabel={copy.reset.submittingLabel}
              className="w-full"
            >
              {copy.reset.submitLabel}
            </Button>
          </form>
        ) : null}
      </CardContent>

      <CardFooter className="justify-between gap-x-4 gap-y-1 border-t-0 px-5 pb-5 pt-0 sm:px-7 sm:pb-7">
        <Link
          href={loginHref}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>{copy.reset.returnToLogin}</span>
        </Link>
        {succeeded ? null : (
          <Link
            href={forgotPasswordHref}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Link2Off className="size-4" aria-hidden="true" />
            <span>{copy.reset.requestNewLink}</span>
          </Link>
        )}
      </CardFooter>
    </Card>
  );
}
