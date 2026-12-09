import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { UserManagement } from '@/features/lecturer/user-management';

export const metadata: Metadata = {
  title: 'Lecturer users',
};

export const dynamic = 'force-dynamic';

export default function LecturerUsersPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <UserManagement />
    </ProtectedPage>
  );
}
