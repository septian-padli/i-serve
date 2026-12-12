import { LandingContent } from '@/features/landing';
import type { UiLocale } from '@/lib/ui/types';
import { DocumentLanguage } from './document-language';
import { localeHref } from './locale';
import { resolveWorkspaceHref } from './public-session';

export async function PublicPage({ locale }: { locale: UiLocale }) {
  const dashboardHref = await resolveWorkspaceHref(locale);
  return (
    <>
      <DocumentLanguage locale={locale} />
      <LandingContent
        locale={locale}
        loginHref={localeHref('/login', locale)}
        registerHref={localeHref('/register', locale)}
        enHref={localeHref('/', 'en')}
        idHref={localeHref('/', 'id')}
        dashboardHref={dashboardHref}
      />
    </>
  );
}
