import type { Metadata } from 'next';
import { DocumentLanguage } from '@/features/application/document-language';
import {
  localeHref,
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';
import { LegalPage } from '@/features/legal';
import { getPublicLegalDocument } from '@/features/legal/legal-document-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const metadata: Metadata = {
  title: 'Privacy Policy',
};

export const dynamic = 'force-dynamic';

export default async function PrivacyPolicyPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.locale);
  const { content, updatedAt } = await getPublicLegalDocument(
    getAuthDb(),
    'privacy',
    locale,
  );

  return (
    <>
      <DocumentLanguage locale={locale} />
      <LegalPage
        document="privacy"
        locale={locale}
        content={content}
        updatedAt={updatedAt}
        loginHref={localeHref('/login', locale)}
        registerHref={localeHref('/register', locale)}
      />
    </>
  );
}
