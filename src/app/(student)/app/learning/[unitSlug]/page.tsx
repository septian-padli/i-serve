import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { UnitDetailView } from '@/features/student/unit-detail-view';

export const metadata: Metadata = {
  title: 'Unit',
};

export const dynamic = 'force-dynamic';

export default async function StudentUnitDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ unitSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { unitSlug } = await params;

  return (
    <ProtectedPage role="student" searchParams={searchParams}>
      <UnitDetailView unitSlug={unitSlug} />
    </ProtectedPage>
  );
}
