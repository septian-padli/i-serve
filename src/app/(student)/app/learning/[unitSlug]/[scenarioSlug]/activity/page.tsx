import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ActivityPractice } from '@/features/student/activity-practice';

export const metadata: Metadata = {
  title: 'Activity practice',
};

export const dynamic = 'force-dynamic';

export default async function StudentActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ unitSlug: string; scenarioSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { unitSlug, scenarioSlug } = await params;

  return (
    <ProtectedPage role="student" searchParams={searchParams}>
      <ActivityPractice unitSlug={unitSlug} scenarioSlug={scenarioSlug} />
    </ProtectedPage>
  );
}
