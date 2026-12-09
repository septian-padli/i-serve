import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { LecturerSettings } from '@/features/lecturer/lecturer-settings';

export const dynamic = 'force-dynamic';

export default function LecturerSettingsPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <LecturerSettings />
    </ProtectedPage>
  );
}
