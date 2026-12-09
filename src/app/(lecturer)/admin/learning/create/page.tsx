import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { UnitCreate } from '@/features/lecturer/unit-create';

export const metadata: Metadata = {
  title: 'Lecturer create unit',
};

export const dynamic = 'force-dynamic';

export default function LecturerUnitCreatePage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <UnitCreate />
    </ProtectedPage>
  );
}
