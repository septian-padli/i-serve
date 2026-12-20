import { describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import type { AccessSnapshot, UnitPublic } from '@/contracts/dto';
import { accessSnapshotRevision } from '@/lib/query/access-client';
import { keys } from '@/lib/query/keys';
import {
  seedPublicUnitEnvelope,
  unitAccessRequest,
  type AuthorizedQueryEnvelope,
} from './unit-cache';

const PROFILE = 'student-unit-cache-test';

function unit(slug: string, title = 'Unit A'): UnitPublic {
  return {
    slug,
    title,
    summary: null,
    objectives: [],
    materials: { type: 'doc', content: [] },
    version: 1,
    scenarios: [
      {
        slug: 'scenario-a',
        title: 'Scenario A',
        summary: null,
        activities: [{ activityType: 'conversation', available: true }],
      },
    ],
  };
}

function snapshot(slug: string, available = true): AccessSnapshot {
  return {
    scope: { profileSlug: PROFILE, role: 'student' },
    units: [{ slug, available, revision: available ? 'u1' : null }],
    scenarios: [],
    banners: [],
    results: [],
  };
}

describe('canonical public unit seeding', () => {
  test('writes the exact authorized envelope shape and request', () => {
    const client = new QueryClient();
    const value = unit('menu-talk');
    const access = snapshot('menu-talk');
    expect(seedPublicUnitEnvelope(client, PROFILE, value, access)).toBe(true);
    const envelope = client.getQueryData<AuthorizedQueryEnvelope<UnitPublic>>(
      keys.publicUnit(PROFILE, 'menu-talk'),
    );
    expect(envelope?.value).toEqual(value);
    expect(envelope?.accessRequest).toEqual(unitAccessRequest('menu-talk'));
    expect(envelope?.revision).toBe(
      accessSnapshotRevision(access, unitAccessRequest('menu-talk')),
    );
  });

  test('never overwrites a newer entry and skips unavailable units', () => {
    const client = new QueryClient();
    const key = keys.publicUnit(PROFILE, 'menu-talk');
    client.setQueryData(key, {
      value: unit('menu-talk', 'Newer'),
      accessRequest: unitAccessRequest('menu-talk'),
      revision: 'newer',
    });
    expect(
      seedPublicUnitEnvelope(
        client,
        PROFILE,
        unit('menu-talk'),
        snapshot('menu-talk'),
      ),
    ).toBe(false);
    expect(
      client.getQueryData<AuthorizedQueryEnvelope<UnitPublic>>(key)?.revision,
    ).toBe('newer');

    expect(
      seedPublicUnitEnvelope(
        client,
        PROFILE,
        unit('denied-unit'),
        snapshot('denied-unit', false),
      ),
    ).toBe(false);
    expect(
      client.getQueryData(keys.publicUnit(PROFILE, 'denied-unit')),
    ).toBeUndefined();
  });
});
