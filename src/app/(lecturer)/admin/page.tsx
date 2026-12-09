import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { LecturerOverview } from '@/features/lecturer/lecturer-overview';

export const dynamic = 'force-dynamic';

export default function LecturerPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <LecturerOverview />
    </ProtectedPage>
  );
}
