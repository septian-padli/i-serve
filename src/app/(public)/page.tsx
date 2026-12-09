import type { Metadata } from 'next';
import { PublicPage } from '@/features/application/public-page';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';

export const metadata: Metadata = {
  title: 'Welcome',
};

export default async function LandingPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  return <PublicPage locale={resolveLocale(params.locale)} />;
}
