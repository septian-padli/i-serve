import type { AccessRequest } from '@/lib/query/access-client';

/**
 * Envelope shape stored by `useAuthorizedQuery`. Views that read a cached
 * entry directly (without displaying it) must use exactly this shape.
 */
export interface AuthorizedQueryEnvelope<TData> {
  readonly value: TData;
  readonly accessRequest: AccessRequest;
  readonly revision: string;
}

/**
 * The single access request used for a public unit everywhere (unit detail,
 * practice content). Keeping one shape means a unit detail loaded once can be
 * reused without a spurious refetch. Catalog card summaries are a separate
 * resource and never seed this cache.
 */
export function unitAccessRequest(unitSlug: string): AccessRequest {
  return { unitSlugs: [unitSlug] };
}
