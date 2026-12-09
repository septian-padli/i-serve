import { cache } from 'react';
import { headers } from 'next/headers';
import { requireRole, type Role } from '@/infrastructure/auth/guard';

/**
 * Request-scoped role guard. Layout and page guards for the same request share
 * one session/profile lookup, while every protected route still performs a real
 * server-side role check.
 */
const roleGuard = cache(async (role: Role) =>
  requireRole(await headers(), [role]),
);

export function requireRoleForRequest(role: Role) {
  return roleGuard(role);
}
