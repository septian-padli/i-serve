import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ResultMonitoring } from '@/features/lecturer/result-monitoring';

export const metadata: Metadata = {
  title: 'Lecturer results',
};

export const dynamic = 'force-dynamic';

export default async function LecturerResultsPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  const initialFromDate =
    typeof params.fromDate === 'string' ? params.fromDate : '';
  const initialToDate = typeof params.toDate === 'string' ? params.toDate : '';
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <ResultMonitoring
        initialFromDate={initialFromDate}
        initialToDate={initialToDate}
      />
    </ProtectedPage>
  );
}
