import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';

export const dynamic = 'force-dynamic';

export default function StudentPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return <ProtectedPage role="student" searchParams={searchParams} />;
}
