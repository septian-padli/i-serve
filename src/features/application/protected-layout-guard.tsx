import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Profile } from '@/contracts/dto/profile';
import { ProtectedAccessDenied } from './protected-access-denied';
import { requireRoleForRequest } from './protected-role-guard';
import { localeHref } from './locale';

/**
 * Shared server guard for a protected route group. The render prop lets each
 * role layout mount only its own client shell and fixtures.
 */
export async function ProtectedRoleGuard({
  role,
  children,
}: {
  role: 'student' | 'lecturer';
  children: (profile: Profile) => ReactNode;
}) {
  const result = await requireRoleForRequest(role);
  if (!result.ok) {
    const locale = result.failure.preferredLocale ?? 'en';
    if (result.failure.status === 401) redirect(localeHref('/login', locale));
    return (
      <ProtectedAccessDenied
        locale={locale}
        status={result.failure.status}
        actualRole={result.failure.actualRole}
        code={result.failure.code}
      />
    );
  }
  return children(result.identity.profile);
}
