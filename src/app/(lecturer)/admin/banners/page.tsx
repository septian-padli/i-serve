import type { Metadata } from 'next';
import type { PageSearchParams } from '@/features/application/locale';
import { ProtectedPage } from '@/features/application/protected-page';
import { BannerManagement } from '@/features/lecturer/banner-management';

export const metadata: Metadata = {
  title: 'Student banners',
};

export const dynamic = 'force-dynamic';

export default function LecturerBannersPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  return (
    <ProtectedPage role="lecturer" searchParams={searchParams}>
      <BannerManagement />
    </ProtectedPage>
  );
}
