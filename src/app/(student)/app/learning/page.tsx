import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { LearningCatalog } from '@/features/student/learning-catalog';

export const metadata: Metadata = {
  title: 'Learning catalog',
};

export const dynamic = 'force-dynamic';

export default function StudentLearningPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="student" searchParams={searchParams}>
      <LearningCatalog />
    </ProtectedPage>
  );
}
