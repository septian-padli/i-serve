'use client';

import * as React from 'react';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Check, MailQuestion } from 'lucide-react';
import { useForm } from 'react-hook-form';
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
import { createRecoverySchema, type RecoveryFormValues } from './schemas';

export interface ForgotPasswordFormProps {
  locale?: UiLocale;
  loginHref?: string;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

export function ForgotPasswordForm({
  locale = 'en',
  loginHref = '/login',
  headingLevel = 'h1',
  className,
}: ForgotPasswordFormProps) {
  const copy = getAuthCopy(locale);
  const uiCopy = getUiCopy(locale);
  const schema = React.useMemo(() => createRecoverySchema(locale), [locale]);
  const resultRef = React.useRef<HTMLDivElement>(null);
  const [checked, setChecked] = React.useState(false);
  const emailId = React.useId();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RecoveryFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  React.useEffect(() => {
    if (checked) {
      resultRef.current?.focus();
    }
  }, [checked]);

  return (
    <Card className={className}>
      <CardHeader className="space-y-2">
        <div>
          <Badge variant="neutral">{copy.common.passwordResetAction}</Badge>
        </div>
        {headingLevel === 'h1' ? (
          <h1 className="text-2xl font-bold tracking-tight text-card-foreground">
            {copy.forgot.title}
          </h1>
        ) : (
          <CardTitle className="text-2xl font-bold tracking-tight">
            {copy.forgot.title}
          </CardTitle>
        )}
        <CardDescription className="leading-relaxed">
          {copy.forgot.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {checked ? (
          <div ref={resultRef} tabIndex={-1} className="outline-none">
            <Alert variant="warning" title={copy.forgot.unavailableTitle}>
              {copy.forgot.unavailableBody}
            </Alert>
          </div>
        ) : null}

        <form
          noValidate
          onSubmit={handleSubmit(() => setChecked(true))}
          className="space-y-4"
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
                placeholder={copy.common.emailPlaceholder}
              />
            )}
          </FormField>

          <Button type="submit" size="lg" className="w-full">
            {copy.forgot.submitLabel}
          </Button>
        </form>

        <section className="space-y-2 border-t border-border pt-4">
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
      </CardContent>

      <CardFooter>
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
