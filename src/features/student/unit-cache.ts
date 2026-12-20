import type { QueryClient } from '@tanstack/react-query';
import type { AccessSnapshot, UnitPublic } from '@/contracts/dto';
import {
  accessSnapshotRevision,
  allRequestedAvailable,
  type AccessRequest,
} from '@/lib/query/access-client';
import { keys } from '@/lib/query/keys';

/**
 * Envelope shape stored by `useAuthorizedQuery`. Views that pre-populate the
 * cache for another view must write exactly this shape or the receiving hook
 * will discard the entry during fresh validation.
 */
export interface AuthorizedQueryEnvelope<TData> {
  readonly value: TData;
  readonly accessRequest: AccessRequest;
  readonly revision: string;
}

/**
 * The single access request used for a public unit everywhere (catalog seed,
 * unit detail, practice content). Keeping one shape means a unit detail loaded
 * from the catalog can be reused without a spurious refetch.
 */
export function unitAccessRequest(unitSlug: string): AccessRequest {
  return { unitSlugs: [unitSlug] };
}

/**
 * Writes a canonical public-unit envelope only when the fresh snapshot proves
 * the unit is still available and the key is empty. An existing (possibly
 * newer) entry is never overwritten.
 */
export function seedPublicUnitEnvelope(
  client: QueryClient,
  profileSlug: string,
  unit: UnitPublic,
  snapshot: AccessSnapshot,
): boolean {
  const request = unitAccessRequest(unit.slug);
  if (!allRequestedAvailable(snapshot, request)) return false;
  const key = keys.publicUnit(profileSlug, unit.slug);
  if (client.getQueryData<AuthorizedQueryEnvelope<UnitPublic>>(key)) {
    return false;
  }
  client.setQueryData<AuthorizedQueryEnvelope<UnitPublic>>(key, {
    value: unit,
    accessRequest: request,
    revision: accessSnapshotRevision(snapshot, request),
  });
  return true;
}
