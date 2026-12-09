import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { StudentSettingsView } from '@/features/student/settings-view';

export const dynamic = 'force-dynamic';

export default function StudentSettingsPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="student" searchParams={searchParams}>
      <StudentSettingsView />
    </ProtectedPage>
  );
}
