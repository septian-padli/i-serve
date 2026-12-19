'use client';

import * as React from 'react';
import type { UiLocale } from '@/lib/ui/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { getAuthCopy } from './auth-copy';
import { resendOutcomeForStatus, type ResendOutcome } from './status-mapping';

type ResendStatus = 'idle' | 'pending' | ResendOutcome;

export interface ResendVerificationControlProps {
  locale?: UiLocale;
  /** Prefills the address when the caller already knows it. */
  email?: string;
  autoFocus?: boolean;
  className?: string;
}

/**
 * Requests a new verification link.
 *
 * The control is deliberately generic: success, cooldown and failure copy never
 * disclose whether an address exists, is already verified or is suppressed.
 */
export function ResendVerificationControl({
  locale = 'en',
  email,
  autoFocus = false,
  className,
}: ResendVerificationControlProps) {
  const copy = getAuthCopy(locale);
  const [value, setValue] = React.useState(email ?? '');
  const [status, setStatus] = React.useState<ResendStatus>('idle');
  const id = React.useId();

  async function submit(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    const normalized = value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setStatus('failed');
      return;
    }
    setStatus('pending');
    try {
      const response = await fetch('/api/auth/send-verification-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalized }),
      });
      setStatus(resendOutcomeForStatus(response.status));
    } catch {
      setStatus('failed');
    }
  }

  const pending = status === 'pending';

  return (
    <form
      className={className}
      onSubmit={submit}
      noValidate
      aria-describedby={`${id}-status`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <FormField
          id={`${id}-email`}
          label={copy.resend.emailLabel}
          className="min-w-0 flex-1"
        >
          {(fieldProps) => (
            <Input
              {...fieldProps}
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              autoFocus={autoFocus}
              placeholder={copy.resend.emailPlaceholder}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </FormField>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? copy.resend.sending : copy.resend.action}
        </Button>
      </div>
      <div id={`${id}-status`} aria-live="polite" className="mt-3">
        {status === 'sent' ? (
          <Alert variant="success">{copy.resend.genericSuccess}</Alert>
        ) : null}
        {status === 'cooling' ? (
          <Alert variant="warning">{copy.resend.cooldown}</Alert>
        ) : null}
        {status === 'unavailable' ? (
          <Alert variant="warning">{copy.resend.serviceUnavailable}</Alert>
        ) : null}
        {status === 'failed' ? (
          <Alert variant="destructive">{copy.resend.failure}</Alert>
        ) : null}
      </div>
    </form>
  );
}
