'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { LoadingState } from '@/components/ui/state-feedback';
import { DocumentLanguage } from '@/features/application/document-language';
import { resolveLocale } from '@/features/application/locale';
import { DEFAULT_UI_LOCALE, getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';

export default function RouteLoading() {
  return (
    <Suspense fallback={<LoadingContent locale={DEFAULT_UI_LOCALE} />}>
      <LoadingWithLocale />
    </Suspense>
  );
}

function LoadingWithLocale() {
  const search = useSearchParams();
  const locale = resolveLocale(search.get('locale') ?? undefined);

  return <LoadingContent locale={locale} />;
}

function LoadingContent({ locale }: { locale: UiLocale }) {
  const copy = getUiCopy(locale);

  return (
    <main
      id="main-content"
      aria-labelledby="loading-title"
      aria-busy="true"
      lang={locale}
      className="flex min-h-dvh w-full flex-col items-center justify-center bg-background px-4 py-12 text-foreground sm:px-6"
    >
      <DocumentLanguage locale={locale} />
      <h1 id="loading-title" className="sr-only">
        {copy.states.loadingDefault}
      </h1>
      <div className="w-full max-w-sm">
        <LoadingState label={copy.states.loadingDefault} />
      </div>
    </main>
  );
}
