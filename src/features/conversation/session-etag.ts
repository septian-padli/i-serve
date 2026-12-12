import { createHash } from 'node:crypto';
import type { DomainFailure } from './policy-gate';

const STRONG_ETAG_PATTERN = /^"[A-Za-z0-9_-]+"$/;

/** Canonical opaque SessionSlug: `ses-` plus 128 random bits. */
export function createSessionSlug(): string {
  return `ses-${crypto.randomUUID().replaceAll('-', '')}`;
}

/**
 * Strong opaque ETag bound to the authoritative session UUID and monotonic
 * stateRevision (`"[A-Za-z0-9_-]+"`).
 */
export function sessionEtag(
  sessionId: string,
  stateRevision: number | string,
): string {
  const digest = createHash('sha256')
    .update(`session:v1:${sessionId}:${stateRevision}`)
    .digest('base64url');
  return `"${digest}"`;
}

export type IfMatchResult =
  { ok: true; etag: string } | { ok: false; failure: DomainFailure };

/** Validates presence and syntax of a required `If-Match` precondition. */
export function requireIfMatch(header: string | null): IfMatchResult {
  if (header === null || header.trim() === '') {
    return {
      ok: false,
      failure: {
        status: 428,
        code: 'PRECONDITION_REQUIRED',
        detail: 'If-Match precondition header is required',
      },
    };
  }

  const trimmed = header.trim();
  if (!STRONG_ETAG_PATTERN.test(trimmed)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'If-Match header must be a strong quoted ETag',
      },
    };
  }

  return { ok: true, etag: trimmed };
}
