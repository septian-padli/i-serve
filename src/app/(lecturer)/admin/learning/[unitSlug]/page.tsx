import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { UnitDetail } from '@/features/lecturer/unit-detail';

export const metadata: Metadata = {
  title: 'Lecturer unit',
};

export const dynamic = 'force-dynamic';

export default async function LecturerUnitDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ unitSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { unitSlug } = await params;
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <UnitDetail unitSlug={unitSlug} />
    </ProtectedPage>
  );
}
