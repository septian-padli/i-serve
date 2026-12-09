import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ResultDetailView } from '@/features/student/result-detail-view';

export const metadata: Metadata = {
  title: 'Result',
};

export const dynamic = 'force-dynamic';

export default async function StudentResultDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { sessionSlug } = await params;

  return (
    <ProtectedPage role="student" searchParams={searchParams}>
      <ResultDetailView sessionSlug={sessionSlug} />
    </ProtectedPage>
  );
}
