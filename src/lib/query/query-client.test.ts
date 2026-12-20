import { describe, expect, test } from 'bun:test';
import { ApiProblemError } from '@/features/learning-content/api-client';
import { isSessionInvalidatingFailure } from './cache-security';
import { keys } from './keys';
import { CACHE_TTL_MS, isTransientGetError } from './query-client';

describe('cache query keys', () => {
  test('scopes every resource by account and role', () => {
    const studentA = keys.studentCatalogCards('student-a', {
      page: 1,
      pageSize: 6,
      search: '',
      sort: 'title',
      direction: 'asc',
    });
    const studentB = keys.studentCatalogCards('student-b', {
      page: 1,
      pageSize: 6,
      search: '',
      sort: 'title',
      direction: 'asc',
    });
    const lecturerA = keys.byResource('student-a', 'lecturer', 'units', {
      page: 1,
    });
    expect(studentA).not.toEqual(studentB);
    expect(studentA).not.toEqual(
      keys.byResource('student-a', 'lecturer', 'catalog', {
        page: 1,
        pageSize: 6,
        search: '',
        sort: 'title',
        direction: 'asc',
      }),
    );
    expect(lecturerA).toContain('lecturer');
  });

  test('changes key when pagination or filters change', () => {
    const base = keys.studentCatalogCards('student-a', {
      page: 1,
      pageSize: 6,
      search: 'greeting',
      sort: 'title',
      direction: 'asc',
    });
    expect(
      keys.studentCatalogCards('student-a', {
        page: 2,
        pageSize: 6,
        search: 'greeting',
        sort: 'title',
        direction: 'asc',
      }),
    ).not.toEqual(base);
    expect(
      keys.studentCatalogCards('student-a', {
        page: 1,
        pageSize: 6,
        search: 'other',
        sort: 'title',
        direction: 'asc',
      }),
    ).not.toEqual(base);
    expect(
      keys.studentHistory('student-a', {
        search: 'a',
        activityFilter: 'all',
        statusFilter: 'all',
        unitFilter: 'all',
      }),
    ).not.toEqual(
      keys.studentHistory('student-a', {
        search: 'b',
        activityFilter: 'all',
        statusFilter: 'all',
        unitFilter: 'all',
      }),
    );
  });

  test('never includes locale in canonical DTO keys', () => {
    expect(keys.publicUnit('student-a', 'unit-1')).not.toContain('locale');
  });
});

describe('query retry and TTL policy', () => {
  test('retries only transient safe-GET failures', () => {
    for (const status of [408, 500, 502, 503, 504]) {
      expect(
        isTransientGetError(new ApiProblemError({ status, message: 'x' })),
      ).toBe(true);
    }
    for (const status of [400, 401, 403, 404, 409, 412, 422, 429]) {
      expect(
        isTransientGetError(new ApiProblemError({ status, message: 'x' })),
      ).toBe(false);
    }
  });

  test('treats 401 and account-level 403 as session invalidating', () => {
    expect(
      isSessionInvalidatingFailure(
        new ApiProblemError({ status: 401, message: 'x' }),
      ),
    ).toBe(true);
    expect(
      isSessionInvalidatingFailure(
        new ApiProblemError({ status: 403, code: 'ACCOUNT_INACTIVE' }),
      ),
    ).toBe(true);
    expect(
      isSessionInvalidatingFailure(
        new ApiProblemError({ status: 403, code: 'PERMISSION_DENIED' }),
      ),
    ).toBe(false);
  });

  test('uses the approved balanced TTL values', () => {
    expect(CACHE_TTL_MS.default).toBe(45_000);
    expect(CACHE_TTL_MS.publishedContent).toBe(180_000);
    expect(CACHE_TTL_MS.personalProjection).toBe(20_000);
    expect(CACHE_TTL_MS.studentHistory).toBe(45_000);
    expect(CACHE_TTL_MS.gcTime).toBe(300_000);
    expect(CACHE_TTL_MS.lecturerManagement).toBeGreaterThanOrEqual(15_000);
    expect(CACHE_TTL_MS.lecturerManagement).toBeLessThanOrEqual(30_000);
    expect(CACHE_TTL_MS.finalizedResult).toBeLessThanOrEqual(60_000);
  });
});
