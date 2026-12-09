import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ResultMonitoring } from '@/features/lecturer/result-monitoring';

export const dynamic = 'force-dynamic';

export default function LecturerResultsPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <ResultMonitoring />
    </ProtectedPage>
  );
}
