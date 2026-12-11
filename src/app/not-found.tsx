'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Compass } from 'lucide-react';
import { SkipLink } from '@/components/layout/skip-link';
import { buttonVariants } from '@/components/ui/button';
import { DocumentLanguage } from '@/features/application/document-language';
import { localeHref, resolveLocale } from '@/features/application/locale';
import { DEFAULT_UI_LOCALE, getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';

export default function NotFound() {
  return (
    // Unmatched URLs are prerendered without request search params. Keep the
    // static English fallback and resolve ?locale after hydration.
    <Suspense fallback={<NotFoundContent locale={DEFAULT_UI_LOCALE} />}>
      <NotFoundWithLocale />
    </Suspense>
  );
}

function NotFoundWithLocale() {
  const search = useSearchParams();
  const locale = resolveLocale(search.get('locale') ?? undefined);

  return <NotFoundContent locale={locale} />;
}

function NotFoundContent({ locale }: { locale: UiLocale }) {
  const copy = getUiCopy(locale);

  return (
    <>
      <SkipLink label={copy.actions.skipToContent} />
      <main
        id="main-content"
        aria-labelledby="not-found-title"
        lang={locale}
        className="application-surface flex min-h-dvh w-full flex-col items-center justify-center bg-background px-4 py-12 text-foreground sm:px-6"
      >
        <DocumentLanguage locale={locale} />
        <div className="flex w-full max-w-lg flex-col items-start gap-4 rounded-3xl border border-border bg-card p-6 sm:p-8">
          <div className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Compass className="size-5" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1
              id="not-found-title"
              className="text-2xl font-semibold tracking-tight text-balance text-foreground"
            >
              {copy.states.notFoundTitle}
            </h1>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground sm:text-base">
              {copy.states.notFoundDescription}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              className={buttonVariants({ variant: 'default' })}
              href={localeHref('/', locale)}
            >
              {copy.nav.student.home}
            </Link>
            <Link
              className={buttonVariants({ variant: 'outline' })}
              href={localeHref('/login', locale)}
            >
              {copy.actions.signIn}
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
