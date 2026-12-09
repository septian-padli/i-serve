import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ResultDetail } from '@/features/lecturer/result-detail';

export const metadata: Metadata = {
  title: 'Lecturer result',
};

export const dynamic = 'force-dynamic';

export default async function LecturerResultDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { sessionSlug } = await params;
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <ResultDetail sessionSlug={sessionSlug} />
    </ProtectedPage>
  );
}
