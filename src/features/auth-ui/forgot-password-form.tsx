'use client';

import { Heading } from '@/components/ui/typography';
import * as React from 'react';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Check, MailQuestion } from 'lucide-react';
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
import { createRecoverySchema, type RecoveryFormValues } from './schemas';
import type { AuthSubmitResult } from './types';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

export interface ForgotPasswordFormProps {
  locale?: UiLocale;
  onSubmit: (values: RecoveryFormValues) => Promise<AuthSubmitResult<'email'>>;
  loginHref?: string;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

type RecoveryOutcome =
  { kind: 'success' } | { kind: 'error'; message: string; cooldown: boolean };

export function ForgotPasswordForm({
  locale = 'en',
  onSubmit,
  loginHref = '/login',
  headingLevel = 'h1',
  className,
}: ForgotPasswordFormProps) {
  const copy = getAuthCopy(locale);
  const uiCopy = getUiCopy(locale);
  const schema = React.useMemo(() => createRecoverySchema(locale), [locale]);
  const resultRef = React.useRef<HTMLDivElement>(null);
  const [outcome, setOutcome] = React.useState<RecoveryOutcome | null>(null);
  const emailId = React.useId();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RecoveryFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  React.useEffect(() => {
    if (outcome) {
      resultRef.current?.focus();
    }
  }, [outcome]);

  const handleValidSubmit = async (values: RecoveryFormValues) => {
    if (isSubmitting) {
      return;
    }
    setOutcome(null);

    try {
      const result = await onSubmit({ email: values.email.trim() });

      if (result && !result.ok) {
        if (result.fieldErrors?.email) {
          setError('email', {
            type: 'server',
            message: result.fieldErrors.email,
          });
        }
        setOutcome({
          kind: 'error',
          message: result.error,
          cooldown: result.errorCode === 'COOLDOWN',
        });
        return;
      }

      setOutcome({ kind: 'success' });
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : copy.common.unexpectedError;
      setOutcome({ kind: 'error', message, cooldown: false });
    }
  };

  const succeeded = outcome?.kind === 'success';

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
            {copy.forgot.title}
          </Heading>
        ) : (
          <CardTitle className={HEADING_CLASS_NAME}>
            {copy.forgot.title}
          </CardTitle>
        )}
        <CardDescription className="text-pretty text-base leading-relaxed">
          {copy.forgot.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6 px-5 pb-5 pt-0 sm:px-7 sm:pb-6">
        {outcome ? (
          <div
            ref={resultRef}
            tabIndex={-1}
            className="scroll-mt-6 outline-none"
          >
            {outcome.kind === 'success' ? (
              <Alert variant="success" title={copy.forgot.successTitle}>
                {copy.forgot.successBody}
              </Alert>
            ) : outcome.cooldown ? (
              <Alert variant="warning" title={copy.common.cooldownTitle}>
                {copy.common.cooldownBody}
              </Alert>
            ) : (
              <Alert variant="destructive" title={copy.forgot.errorTitle}>
                {outcome.message}
              </Alert>
            )}
          </div>
        ) : null}

        {succeeded ? null : (
          <form
            noValidate
            onSubmit={handleSubmit(handleValidSubmit)}
            aria-busy={isSubmitting || undefined}
            className="space-y-5"
          >
            <FormField
              id={emailId}
              label={copy.common.emailLabel}
              required
              requiredText={uiCopy.actions.requiredIndicator}
              description={copy.forgot.emailHelper}
              error={errors.email?.message}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  {...register('email')}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="send"
                  autoFocus
                  disabled={isSubmitting}
                  placeholder={copy.common.emailPlaceholder}
                />
              )}
            </FormField>

            <Button
              type="submit"
              size="lg"
              loading={isSubmitting}
              loadingLabel={copy.forgot.submittingLabel}
              className="w-full"
            >
              {copy.forgot.submitLabel}
            </Button>
          </form>
        )}

        {succeeded ? null : (
          <section className="space-y-3 border-t border-border pt-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <MailQuestion
                className="size-4 text-secondary"
                aria-hidden="true"
              />
              <span>{copy.forgot.alternateTitle}</span>
            </h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {copy.forgot.alternateItems.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>

      <CardFooter className="border-t-0 px-5 pb-5 pt-0 sm:px-7 sm:pb-7">
        <Link
          href={loginHref}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>{copy.forgot.returnToLogin}</span>
        </Link>
      </CardFooter>
    </Card>
  );
}
