import { describe, expect, test } from 'bun:test';
import { parseCatalogView } from '../../src/features/learning-content/student-catalog';

function params(init?: Record<string, string>): URLSearchParams {
  return new URLSearchParams(init);
}

describe('parseCatalogView', () => {
  test('keeps the unchanged list view when view is absent', () => {
    expect(parseCatalogView(params())).toEqual({ ok: true, view: 'default' });
  });

  test('accepts view=card', () => {
    expect(parseCatalogView(params({ view: 'card' }))).toEqual({
      ok: true,
      view: 'card',
    });
  });

  for (const invalid of ['', 'list', 'CARD', 'cards', ' card ']) {
    test(`rejects unsupported view ${JSON.stringify(invalid)}`, () => {
      const result = parseCatalogView(params({ view: invalid }));
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.failure.status).toBe(400);
      expect(result.failure.code).toBe('VALIDATION_FAILED');
      expect(result.failure.detail).toBe('view must be one of: card');
    });
  }
});
