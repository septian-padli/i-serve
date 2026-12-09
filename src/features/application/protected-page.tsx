import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { requireRole } from '@/infrastructure/auth/guard';
import { ProtectedDashboard } from './protected-dashboard';
import { DocumentLanguage } from './document-language';
import { localeHref, resolveLocale, type PageSearchParams } from './locale';

export async function ProtectedPage({
  role,
  searchParams,
  children,
}: {
  role: 'student' | 'lecturer';
  searchParams: PageSearchParams;
  children?: ReactNode;
}) {
  const params = await searchParams;
  const result = await requireRole(await headers(), [role]);
  const locale = resolveLocale(
    params.locale,
    result.ok ? result.identity.profile.preferredLocale : null,
  );
  if (!result.ok) {
    if (result.failure.status === 401) redirect(localeHref('/login', locale));
    const unavailable = result.failure.status === 503;
    return (
      <main lang={locale} className="mx-auto max-w-lg space-y-5 px-6 py-16">
        <DocumentLanguage locale={locale} />
        <h1 className="text-2xl font-bold">
          {locale === 'id'
            ? unavailable
              ? 'Layanan belum tersedia'
              : 'Akses ditolak'
            : unavailable
              ? 'Service unavailable'
              : 'Access denied'}
        </h1>
        <p>
          {locale === 'id'
            ? unavailable
              ? 'Tidak dapat memeriksa sesi. Coba lagi nanti.'
              : 'Akun Anda tidak memiliki akses ke halaman ini.'
            : unavailable
              ? 'Unable to check your session. Try again later.'
              : 'Your account does not have access to this page.'}
        </p>
        <Link
          className="inline-flex min-h-11 items-center rounded-md px-3 text-primary underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          href={localeHref('/login', locale)}
        >
          {locale === 'id' ? 'Kembali ke halaman masuk' : 'Return to sign in'}
        </Link>
      </main>
    );
  }
  return (
    <ProtectedDashboard profile={result.identity.profile} locale={locale}>
      {children}
    </ProtectedDashboard>
  );
}
