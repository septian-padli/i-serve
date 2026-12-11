import { createHash } from 'node:crypto';
import type { DomainFailure } from './http';

const STRONG_ETAG_PATTERN = /^"[A-Za-z0-9_-]+"$/;

/**
 * Computes a deterministic strong opaque ETag (`"[A-Za-z0-9_-]+"`) from an
 * entity's authoritative database state fingerprint.
 */
export function computeEntityEtag(
  namespace: string,
  parts: ReadonlyArray<string | number | boolean | null | undefined>,
): string {
  const payload = [
    namespace,
    ...parts.map((part) => String(part ?? 'null')),
  ].join(':');
  const digest = createHash('sha256').update(payload).digest('base64url');
  return `"${digest}"`;
}

export type IfMatchResult =
  { ok: true; etag: string } | { ok: false; failure: DomainFailure };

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

export function verifyIfMatch(
  header: string | null,
  currentEtag: string,
): { ok: true } | { ok: false; failure: DomainFailure } {
  const parsed = requireIfMatch(header);
  if (!parsed.ok) return parsed;
  if (parsed.etag !== currentEtag) {
    return {
      ok: false,
      failure: {
        status: 412,
        code: 'STALE_VERSION',
        detail: 'Resource state changed; refresh ETag and retry',
      },
    };
  }
  return { ok: true };
}

export type ExactlyOnePrecondition =
  { kind: 'create' } | { kind: 'update'; etag: string };

export function parseCreateOrUpdatePrecondition(
  ifNoneMatch: string | null,
  ifMatch: string | null,
):
  | { ok: true; precondition: ExactlyOnePrecondition }
  | { ok: false; failure: DomainFailure } {
  const hasNoneMatch = ifNoneMatch !== null && ifNoneMatch.trim() !== '';
  const hasMatch = ifMatch !== null && ifMatch.trim() !== '';

  if (hasNoneMatch && hasMatch) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Provide either If-None-Match or If-Match, not both',
      },
    };
  }

  if (!hasNoneMatch && !hasMatch) {
    return {
      ok: false,
      failure: {
        status: 428,
        code: 'PRECONDITION_REQUIRED',
        detail: 'If-None-Match: * or If-Match header is required',
      },
    };
  }

  if (hasNoneMatch) {
    if (ifNoneMatch!.trim() !== '*') {
      return {
        ok: false,
        failure: {
          status: 400,
          code: 'VALIDATION_FAILED',
          detail: 'If-None-Match must be "*"',
        },
      };
    }
    return { ok: true, precondition: { kind: 'create' } };
  }

  const parsed = requireIfMatch(ifMatch);
  if (!parsed.ok) return parsed;
  return { ok: true, precondition: { kind: 'update', etag: parsed.etag } };
}
