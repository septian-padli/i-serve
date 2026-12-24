'use client';

import { Alert } from '@/components/ui/alert';
import type { UiLocale } from '@/lib/ui/types';
import { getAuthCopy } from './auth-copy';

/** Compact EN/ID disclosure shown at sign-in for seeded internal QA workspaces. */
export function InternalQaNotice({ locale }: { locale: UiLocale }) {
  const copy = getAuthCopy(locale).internalQa;
  return (
    <Alert
      variant="info"
      data-testid="internal-qa-disclosure"
      title={copy.title}
    >
      <p lang="en">{copy.bodyEn}</p>
      <p lang="id">{copy.bodyId}</p>
    </Alert>
  );
}
