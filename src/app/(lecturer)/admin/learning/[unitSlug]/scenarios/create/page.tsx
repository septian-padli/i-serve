import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ScenarioCreate } from '@/features/lecturer/scenario-create';

export const metadata: Metadata = {
  title: 'Lecturer create scenario',
};

export const dynamic = 'force-dynamic';

export default async function LecturerScenarioCreatePage({
  params,
  searchParams,
}: {
  params: Promise<{ unitSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { unitSlug } = await params;
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <ScenarioCreate unitSlug={unitSlug} />
    </ProtectedPage>
  );
}
