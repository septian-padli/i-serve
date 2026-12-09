import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ScenarioDetail } from '@/features/lecturer/scenario-detail';

export const metadata: Metadata = {
  title: 'Lecturer scenario',
};

export const dynamic = 'force-dynamic';

export default async function LecturerScenarioDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ unitSlug: string; scenarioSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { unitSlug, scenarioSlug } = await params;
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <ScenarioDetail unitSlug={unitSlug} scenarioSlug={scenarioSlug} />
    </ProtectedPage>
  );
}
