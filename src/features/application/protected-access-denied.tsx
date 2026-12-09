'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { UiLocale } from '@/lib/ui/types';
import { getUiCopy } from '@/lib/ui/i18n';
import type { Role } from '@/infrastructure/auth/guard';
import { DocumentLanguage } from './document-language';
import { localeHref, resolveLocale } from './locale';
import { SkipLink } from '@/components/layout/skip-link';

const WORKSPACE_PATH: Record<Role, string> = {
  student: '/app',
  lecturer: '/admin',
};

export function ProtectedAccessDenied({
  locale: fallbackLocale,
  status,
  actualRole,
}: {
  /**
   * Server-known locale. The URL locale (`?locale=id`) is the same EN/ID switch
   * the protected shell uses, so it wins here too and keeps a denial localized
   * even when the profile has no persisted preferred locale.
   */
  locale: UiLocale;
  status: 401 | 403 | 503;
  actualRole?: Role;
}) {
  const search = useSearchParams();
  const locale = resolveLocale(
    search.get('locale') ?? undefined,
    fallbackLocale,
  );
  const copy = getUiCopy(locale);
  const unavailable = status === 503;
  const workspaceHref =
    status === 403 && actualRole
      ? localeHref(WORKSPACE_PATH[actualRole], locale)
      : null;

  return (
    <>
      <SkipLink label={copy.actions.skipToContent} />
      <main
        id="main-content"
        lang={locale}
        className="mx-auto max-w-lg space-y-5 px-6 py-16"
      >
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
        <div className="flex flex-wrap gap-3">
          {workspaceHref ? (
            <Link
              className="inline-flex min-h-11 items-center rounded-md px-3 text-primary underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              href={workspaceHref}
            >
              {locale === 'id'
                ? 'Kembali ke ruang kerja'
                : 'Return to workspace'}
            </Link>
          ) : null}
          <Link
            className="inline-flex min-h-11 items-center rounded-md px-3 text-primary underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            href={localeHref('/login', locale)}
          >
            {locale === 'id' ? 'Kembali ke halaman masuk' : 'Return to sign in'}
          </Link>
        </div>
      </main>
    </>
  );
}
