import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { HistoryList } from '@/features/student/history-list';

export const dynamic = 'force-dynamic';

export default function StudentHistoryPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="student" searchParams={searchParams}>
      <HistoryList />
    </ProtectedPage>
  );
}
