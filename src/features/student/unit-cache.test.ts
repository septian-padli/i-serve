import { describe, expect, test } from 'bun:test';
import type { AccessSnapshot } from '@/contracts/dto';
import { allRequestedAvailable } from '@/lib/query/access-client';
import { keys } from '@/lib/query/keys';
import { unitAccessRequest } from './unit-cache';

const PROFILE = 'student-unit-cache-test';

const CATALOG_QUERY = {
  page: 1,
  pageSize: 6,
  search: '',
  sort: 'title',
  direction: 'asc',
} as const;

function snapshot(overrides: Partial<AccessSnapshot> = {}): AccessSnapshot {
  return {
    scope: { profileSlug: PROFILE, role: 'student' },
    units: [{ slug: 'menu-talk', available: true, revision: 'u1' }],
    scenarios: [],
    banners: [],
    results: [],
    ...overrides,
  };
}

describe('canonical public unit detail cache', () => {
  test('detail access requests only the unit and carries no catalog context', () => {
    expect(unitAccessRequest('menu-talk')).toEqual({
      unitSlugs: ['menu-talk'],
    });
    expect('catalog' in unitAccessRequest('menu-talk')).toBe(false);
    expect(
      allRequestedAvailable(snapshot(), unitAccessRequest('menu-talk')),
    ).toBe(true);
  });

  test('a catalog revision alone never authorizes a unit detail request', () => {
    const catalogOnly = snapshot({
      units: [],
      catalog: { revision: 'catalog-r1' },
    });
    expect(
      allRequestedAvailable(catalogOnly, unitAccessRequest('menu-talk')),
    ).toBe(false);
  });

  test('detail and catalog card entries never alias in the cache', () => {
    const detailKey = keys.publicUnit(PROFILE, 'menu-talk');
    const cardKey = keys.studentCatalogCards(PROFILE, CATALOG_QUERY);
    expect(detailKey).not.toEqual(cardKey);
    expect(cardKey.slice(0, detailKey.length)).not.toEqual(detailKey);
    expect(detailKey.slice(0, cardKey.length)).not.toEqual(cardKey);
  });
});
