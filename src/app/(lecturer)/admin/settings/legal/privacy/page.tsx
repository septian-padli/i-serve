import type { Metadata } from 'next';
import type { PageSearchParams } from '@/features/application/locale';
import { ProtectedPage } from '@/features/application/protected-page';
import { LegalDocumentEditor } from '@/features/legal/legal-document-editor';

export const metadata: Metadata = {
  title: 'Edit Privacy Policy',
};

export const dynamic = 'force-dynamic';

export default function LegalPrivacyEditorPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <LegalDocumentEditor document="privacy" />
    </ProtectedPage>
  );
}
