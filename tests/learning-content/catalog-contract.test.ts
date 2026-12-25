import { describe, expect, test } from 'bun:test';
import type { UnitCard } from '../../src/contracts/dto';
import {
  catalogContextsEqual,
  catalogQueryContextKey,
  normalizeCatalogSearch,
  normalizeStudentCatalogQuery,
  parseCatalogQueryParam,
  parseStudentCatalogQuery,
  serializeStudentCatalogQuery,
} from '../../src/features/learning-content/catalog-query';
import { computeCatalogCollectionRevision } from '../../src/features/learning-content/catalog-revision';

const CARD: UnitCard = {
  slug: 'menu-talk',
  title: 'Menu Talk',
  summary: 'Explaining daily specials.',
  objectives: [{ key: 'describe-specials', text: 'Describe daily specials.' }],
  objectiveCount: 3,
  scenarioCount: 2,
  availableActivities: ['conversation', 'activity'],
  version: 2,
};

function query(raw: string) {
  return parseStudentCatalogQuery(new URLSearchParams(raw));
}

describe('student catalog query parser', () => {
  test('applies documented defaults', () => {
    const parsed = query('');
    expect(parsed).toEqual({
      ok: true,
      query: {
        page: 1,
        pageSize: 20,
        sort: 'title',
        direction: 'asc',
        search: '',
      },
    });
  });

  test('normalizes search with trim and lower case', () => {
    expect(normalizeCatalogSearch('  CAFÉ  ')).toBe('café');
    const parsed = query('search=%20%20Menu%20Talk%20');
    expect(parsed.ok && parsed.query.search).toBe('menu talk');
  });

  test.each([
    ['page=0', 'page'],
    ['page=-1', 'page'],
    ['page=1.5', 'page'],
    ['page=abc', 'page'],
    ['pageSize=0', 'pageSize'],
    ['pageSize=101', 'pageSize'],
    ['pageSize=ten', 'pageSize'],
    ['sort=summary', 'sort'],
    ['direction=sideways', 'direction'],
  ])('rejects %s', (raw, label) => {
    const parsed = query(raw);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.detail).toContain(label);
  });

  test('accepts the documented boundaries', () => {
    for (const raw of [
      'page=1&pageSize=1',
      'page=999&pageSize=100',
      'sort=slug&direction=desc',
    ]) {
      expect(query(raw).ok).toBe(true);
    }
  });

  test('serializes canonically and round-trips', () => {
    const parsed = query(
      'page=2&pageSize=6&sort=slug&direction=desc&search=Menu',
    );
    if (!parsed.ok) throw new Error('expected a valid query');
    const serialized = serializeStudentCatalogQuery(parsed.query);
    const reparsed = query(serialized);
    expect(reparsed.ok && reparsed.query).toEqual(parsed.query);
  });

  test('context key treats equivalent input as equal', () => {
    const left = normalizeStudentCatalogQuery({
      page: 1,
      pageSize: 6,
      search: '  MENU ',
    });
    const right = normalizeStudentCatalogQuery({
      page: 1,
      pageSize: 6,
      search: 'menu',
    });
    expect(catalogQueryContextKey(left)).toBe(catalogQueryContextKey(right));
    expect(catalogContextsEqual(left, right)).toBe(true);
    expect(catalogContextsEqual(left, { ...right, page: 2 })).toBe(false);
  });
});

describe('catalog access query parameter', () => {
  test('absent parameter requests no catalog context', () => {
    expect(parseCatalogQueryParam(null)).toEqual({ ok: true, query: null });
  });

  test('parses the canonical serialized context', () => {
    const parsed = parseCatalogQueryParam('page=1&pageSize=6&search=menu');
    expect(parsed.ok && parsed.query).toMatchObject({
      page: 1,
      pageSize: 6,
      search: 'menu',
    });
  });

  test('rejects malformed contexts and oversized values', () => {
    const malformed = parseCatalogQueryParam('page=0');
    expect(malformed.ok).toBe(false);
    const oversized = parseCatalogQueryParam(`search=${'a'.repeat(2049)}`);
    expect(oversized.ok).toBe(false);
  });
});

describe('page-scoped collection revision', () => {
  const baseQuery = normalizeStudentCatalogQuery({
    page: 1,
    pageSize: 6,
    sort: 'title',
    direction: 'asc',
    search: '',
  });

  test('is deterministic for identical input', () => {
    expect(computeCatalogCollectionRevision(baseQuery, [CARD], 1)).toBe(
      computeCatalogCollectionRevision(baseQuery, [CARD], 1),
    );
  });

  test.each([
    ['page', { ...baseQuery, page: 2 }, [CARD], 1],
    ['pageSize', { ...baseQuery, pageSize: 12 }, [CARD], 1],
    ['sort', { ...baseQuery, sort: 'slug' as const }, [CARD], 1],
    ['direction', { ...baseQuery, direction: 'desc' as const }, [CARD], 1],
    ['search', { ...baseQuery, search: 'menu' }, [CARD], 1],
    ['total', baseQuery, [CARD], 2],
    ['slug', baseQuery, [{ ...CARD, slug: 'other-unit' }], 1],
    ['title', baseQuery, [{ ...CARD, title: 'Changed' }], 1],
    ['summary', baseQuery, [{ ...CARD, summary: null }], 1],
    [
      'objectives',
      baseQuery,
      [{ ...CARD, objectives: [{ key: 'k', text: 'Changed objective.' }] }],
      1,
    ],
    ['objectiveCount', baseQuery, [{ ...CARD, objectiveCount: 4 }], 1],
    ['scenarioCount', baseQuery, [{ ...CARD, scenarioCount: 3 }], 1],
    [
      'availableActivities',
      baseQuery,
      [
        {
          ...CARD,
          availableActivities: [
            'vocab_focus',
          ] satisfies UnitCard['availableActivities'],
        },
      ],
      1,
    ],
    ['version', baseQuery, [{ ...CARD, version: 3 }], 1],
    ['membership', baseQuery, [], 1],
    ['order', baseQuery, [{ ...CARD, slug: 'zzz' }, CARD], 1],
  ])('changes when %s changes', (_label, nextQuery, items, total) => {
    expect(computeCatalogCollectionRevision(nextQuery, items, total)).not.toBe(
      computeCatalogCollectionRevision(baseQuery, [CARD], 1),
    );
  });

  test('stays stable for an unchanged page and is page-scoped', () => {
    const first = computeCatalogCollectionRevision(baseQuery, [CARD], 1);
    const second = computeCatalogCollectionRevision(
      normalizeStudentCatalogQuery({ ...baseQuery }),
      [{ ...CARD }],
      1,
    );
    expect(second).toBe(first);
    expect(
      computeCatalogCollectionRevision({ ...baseQuery, page: 2 }, [CARD], 1),
    ).not.toBe(first);
  });

  test('normalizes search before hashing', () => {
    expect(
      computeCatalogCollectionRevision(
        { ...baseQuery, search: ' MENU ' },
        [],
        0,
      ),
    ).toBe(
      computeCatalogCollectionRevision({ ...baseQuery, search: 'menu' }, [], 0),
    );
  });
});
