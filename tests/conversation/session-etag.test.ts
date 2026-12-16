import { describe, expect, test } from 'bun:test';
import {
  createSessionSlug,
  requireIfMatch,
  sessionEtag,
} from '../../src/features/conversation/session-etag';

const SESSION_ID = '0195b6f0-7c1a-7000-8000-000000000001';

describe('createSessionSlug', () => {
  test('produces an opaque ses- slug with 128 random bits', () => {
    const slug = createSessionSlug();
    expect(slug).toMatch(/^ses-[0-9a-f]{32}$/);
    expect(createSessionSlug()).not.toBe(slug);
  });
});

describe('sessionEtag', () => {
  test('is deterministic, strongly quoted and bound to id and revision', () => {
    const first = sessionEtag(SESSION_ID, 1);
    const same = sessionEtag(SESSION_ID, 1);
    const nextRevision = sessionEtag(SESSION_ID, 2);
    const otherSession = sessionEtag('0195b6f0-7c1a-7000-8000-000000000002', 1);

    expect(first).toBe(same);
    expect(first).toMatch(/^"[A-Za-z0-9_-]+"$/);
    expect(nextRevision).not.toBe(first);
    expect(otherSession).not.toBe(first);
  });

  test('stores string state revisions identically to numbers', () => {
    expect(sessionEtag(SESSION_ID, 7)).toBe(sessionEtag(SESSION_ID, '7'));
  });
});

describe('requireIfMatch', () => {
  test('rejects a missing precondition with 428', () => {
    for (const header of [null, '', '   ']) {
      const result = requireIfMatch(header);
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected failure');
      expect(result.failure.status).toBe(428);
      expect(result.failure.code).toBe('PRECONDITION_REQUIRED');
    }
  });

  test('rejects weak, unquoted or comma-joined ETags', () => {
    for (const header of ['W/"abc"', 'abc', '"a", "b"', '*']) {
      const result = requireIfMatch(header);
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected failure');
      expect(result.failure.status).toBe(400);
      expect(result.failure.code).toBe('VALIDATION_FAILED');
    }
  });

  test('accepts a strong quoted ETag and trims surrounding space', () => {
    const result = requireIfMatch(`  ${sessionEtag(SESSION_ID, 3)}  `);
    expect(result).toEqual({ ok: true, etag: sessionEtag(SESSION_ID, 3) });
  });
});
