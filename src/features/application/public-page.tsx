import { LandingContent } from '@/features/landing';
import type { UiLocale } from '@/lib/ui/types';
import { DocumentLanguage } from './document-language';
import { localeHref } from './locale';

export function PublicPage({ locale }: { locale: UiLocale }) {
  return (
    <>
      <DocumentLanguage locale={locale} />
      <LandingContent
        locale={locale}
        loginHref={localeHref('/login', locale)}
        registerHref={localeHref('/register', locale)}
        enHref={localeHref('/', 'en')}
        idHref={localeHref('/', 'id')}
      />
    </>
  );
}
