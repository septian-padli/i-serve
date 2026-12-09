'use client';

import * as React from 'react';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Eye, EyeOff, KeyRound, Link2Off } from 'lucide-react';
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
import {
  createResetPreviewSchema,
  type ResetPreviewFormValues,
} from './schemas';
import { classifyAuthLinkToken } from './token-state';

export interface ResetPasswordFormProps {
  locale?: UiLocale;
  token?: string | null;
  loginHref?: string;
  forgotPasswordHref?: string;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

export function ResetPasswordForm({
  locale = 'en',
  token = null,
  loginHref = '/login',
  forgotPasswordHref = '/forgot-password',
  headingLevel = 'h1',
  className,
}: ResetPasswordFormProps) {
  const copy = getAuthCopy(locale);
  const uiCopy = getUiCopy(locale);
  const tokenState = classifyAuthLinkToken(token);
  const canPreview = tokenState === 'unverifiable';
  const schema = React.useMemo(
    () => createResetPreviewSchema(locale),
    [locale],
  );

  const resultRef = React.useRef<HTMLDivElement>(null);
  const [previewed, setPreviewed] = React.useState(false);
  const [showPassword, setShowPassword] = React.useState(false);
  const passwordId = React.useId();
  const confirmId = React.useId();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPreviewFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirmPassword: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  React.useEffect(() => {
    if (previewed) {
      resultRef.current?.focus();
    }
  }, [previewed]);

  const linkState =
    tokenState === 'missing'
      ? { title: copy.reset.missingTitle, body: copy.reset.missingBody }
      : tokenState === 'malformed'
        ? { title: copy.reset.malformedTitle, body: copy.reset.malformedBody }
        : null;

  return (
    <Card className={className}>
      <CardHeader className="space-y-2">
        <div>
          <Badge variant="neutral">
            <KeyRound aria-hidden="true" />
            {copy.common.passwordResetAction}
          </Badge>
        </div>
        {headingLevel === 'h1' ? (
          <h1 className="text-2xl font-bold tracking-tight text-card-foreground">
            {copy.reset.title}
          </h1>
        ) : (
          <CardTitle className="text-2xl font-bold tracking-tight">
            {copy.reset.title}
          </CardTitle>
        )}
        <CardDescription className="leading-relaxed">
          {copy.reset.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {linkState ? (
          <Alert variant="warning" title={linkState.title}>
            {linkState.body}
          </Alert>
        ) : (
          <Alert variant="warning" title={copy.reset.unavailableTitle}>
            {copy.reset.unavailableBody}
          </Alert>
        )}

        {canPreview ? (
          <>
            {previewed ? (
              <div ref={resultRef} tabIndex={-1} className="outline-none">
                <Alert variant="info" title={copy.reset.resultTitle}>
                  {copy.reset.resultBody}
                </Alert>
              </div>
            ) : null}

            <form
              noValidate
              onSubmit={handleSubmit(() => setPreviewed(true))}
              className="space-y-4"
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
                      className="pr-12"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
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
                  />
                )}
              </FormField>

              <Button type="submit" size="lg" className="w-full">
                {copy.reset.submitLabel}
              </Button>
            </form>
          </>
        ) : null}
      </CardContent>

      <CardFooter className="justify-between gap-2">
        <Link
          href={loginHref}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>{copy.reset.returnToLogin}</span>
        </Link>
        {canPreview ? null : (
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
