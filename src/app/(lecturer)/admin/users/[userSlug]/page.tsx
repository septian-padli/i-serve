import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { UserDetail } from '@/features/lecturer/user-detail';

export const dynamic = 'force-dynamic';

export default async function LecturerUserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ userSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { userSlug } = await params;
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <UserDetail userSlug={userSlug} />
    </ProtectedPage>
  );
}
