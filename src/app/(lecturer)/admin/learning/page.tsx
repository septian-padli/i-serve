import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { UnitManagement } from '@/features/lecturer/unit-management';

export const metadata: Metadata = {
  title: 'Lecturer learning',
};

export const dynamic = 'force-dynamic';

export default function LecturerLearningPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <UnitManagement />
    </ProtectedPage>
  );
}
