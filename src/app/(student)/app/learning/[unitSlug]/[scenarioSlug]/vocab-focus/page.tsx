import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { VocabFocusPractice } from '@/features/student/vocab-focus-practice';

export const metadata: Metadata = {
  title: 'Language Boost',
};

export const dynamic = 'force-dynamic';

export default async function StudentVocabFocusPage({
  params,
  searchParams,
}: {
  params: Promise<{ unitSlug: string; scenarioSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { unitSlug, scenarioSlug } = await params;

  return (
    <ProtectedPage role="student" searchParams={searchParams}>
      <VocabFocusPractice unitSlug={unitSlug} scenarioSlug={scenarioSlug} />
    </ProtectedPage>
  );
}
