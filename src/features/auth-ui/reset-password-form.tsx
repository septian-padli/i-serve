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
import {
  createResetPreviewSchema,
  type ResetPreviewFormValues,
} from './schemas';
import { classifyAuthLinkToken } from './token-state';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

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
        ) : (
          <Alert variant="warning" title={copy.reset.unavailableTitle}>
            {copy.reset.unavailableBody}
          </Alert>
        )}

        {canPreview ? (
          <>
            {previewed ? (
              <div
                ref={resultRef}
                tabIndex={-1}
                className="scroll-mt-6 outline-none"
              >
                <Alert variant="info" title={copy.reset.resultTitle}>
                  {copy.reset.resultBody}
                </Alert>
              </div>
            ) : null}

            <form
              noValidate
              onSubmit={handleSubmit(() => setPreviewed(true))}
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

      <CardFooter className="justify-between gap-x-4 gap-y-1 border-t-0 px-5 pb-5 pt-0 sm:px-7 sm:pb-7">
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
