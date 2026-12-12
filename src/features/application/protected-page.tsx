import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ProtectedAccessDenied } from './protected-access-denied';
import { ProtectedDashboardRoute } from './protected-dashboard-route';
import { requireRoleForRequest } from './protected-role-guard';
import { localeHref, resolveLocale, type PageSearchParams } from './locale';

/**
 * Per-route server guard. The protected segment layout owns the persistent
 * shell/provider; this keeps every direct route independently authorized.
 */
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
  const result = await requireRoleForRequest(role);
  const locale = resolveLocale(
    params.locale,
    result.ok ? result.identity.profile.preferredLocale : null,
  );
  if (!result.ok) {
    if (result.failure.status === 401) redirect(localeHref('/login', locale));
    return (
      <ProtectedAccessDenied
        locale={locale}
        status={result.failure.status}
        code={result.failure.code}
      />
    );
  }
  return <>{children ?? <ProtectedDashboardRoute />}</>;
}
