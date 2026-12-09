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
    if (result.failure.status === 401) redirect(localeHref('/login', 'en'));
    return <ProtectedAccessDenied locale="en" status={result.failure.status} />;
  }
  return children(result.identity.profile);
}
