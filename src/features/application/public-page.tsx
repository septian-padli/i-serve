'use client';

import { PublicShell } from '@/components/layout/public-shell';
import { LandingContent } from '@/features/landing';
import type { UiLocale } from '@/lib/ui/types';
import { DocumentLanguage } from './document-language';
import { localeHref } from './locale';

export function PublicPage({ locale }: { locale: UiLocale }) {
  return (
    <PublicShell
      locale={locale}
      localeHrefBuilder={(next) => localeHref('/', next)}
      loginHref={localeHref('/login', locale)}
      registerHref={localeHref('/register', locale)}
    >
      <DocumentLanguage locale={locale} />
      <LandingContent
        locale={locale}
        loginHref={localeHref('/login', locale)}
        registerHref={localeHref('/register', locale)}
      />
    </PublicShell>
  );
}
