'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import { SkipLink } from '@/components/layout/skip-link';
import { Button, buttonVariants } from '@/components/ui/button';
import { DocumentLanguage } from '@/features/application/document-language';
import { localeHref, resolveLocale } from '@/features/application/locale';
import { DEFAULT_UI_LOCALE, getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';

export default function Error({ reset }: { reset: () => void }) {
  return (
    <Suspense
      fallback={<ErrorContent locale={DEFAULT_UI_LOCALE} reset={reset} />}
    >
      <ErrorWithLocale reset={reset} />
    </Suspense>
  );
}

function ErrorWithLocale({ reset }: { reset: () => void }) {
  const search = useSearchParams();
  const locale = resolveLocale(search.get('locale') ?? undefined);

  return <ErrorContent locale={locale} reset={reset} />;
}

function ErrorContent({
  locale,
  reset,
}: {
  locale: UiLocale;
  reset: () => void;
}) {
  const copy = getUiCopy(locale);

  return (
    <>
      <SkipLink label={copy.actions.skipToContent} />
      <main
        id="main-content"
        aria-labelledby="error-title"
        lang={locale}
        className="application-surface flex min-h-dvh w-full flex-col items-center justify-center bg-background px-4 py-12 text-foreground sm:px-6"
      >
        <DocumentLanguage locale={locale} />
        <div className="flex w-full max-w-lg flex-col items-start gap-4 rounded-3xl border border-border bg-card p-6 sm:p-8">
          <div className="flex size-11 items-center justify-center rounded-xl bg-destructive-subtle text-destructive">
            <AlertTriangle className="size-5" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1
              id="error-title"
              className="text-2xl font-semibold tracking-tight text-balance text-foreground"
            >
              {copy.states.errorDefaultTitle}
            </h1>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground sm:text-base">
              {copy.states.errorRecoveryDescription}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="button" variant="default" onClick={reset}>
              {copy.actions.retry}
            </Button>
            <Link
              className={buttonVariants({ variant: 'outline' })}
              href={localeHref('/', locale)}
            >
              {copy.nav.student.home}
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
