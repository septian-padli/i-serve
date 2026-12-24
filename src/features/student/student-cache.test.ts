import { describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { accessSnapshotRevision } from '@/lib/query/access-client';
import { keys } from '@/lib/query/keys';
import { invalidateStudentSessionCaches } from './student-cache';

const PROFILE = 'student-cache-test';
const SESSION = 'ses-cache-0001';

describe('student session invalidation', () => {
  test('marks result summary, history, dashboard, projection and statistics stale', async () => {
    const client = new QueryClient();
    const targets = [
      keys.studentResultSummary(PROFILE, SESSION),
      keys.studentHistory(PROFILE, {
        search: '',
        activityFilter: 'all',
        statusFilter: 'all',
        unitFilter: 'all',
      }),
      keys.studentDashboard(PROFILE),
      keys.studentDashboardProjection(PROFILE, ['unit-a']),
      keys.byResource(PROFILE, 'student', 'unit-statistics'),
      keys.byResource(PROFILE, 'student', 'pilot-statistics'),
    ];
    for (const key of targets) client.setQueryData(key, { value: 1 });

    await invalidateStudentSessionCaches(client, PROFILE, SESSION);

    for (const key of targets) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    }
  });

  test('does not touch another account scope', async () => {
    const client = new QueryClient();
    const other = keys.studentDashboard('student-other');
    client.setQueryData(other, { value: 1 });

    await invalidateStudentSessionCaches(client, PROFILE, SESSION);

    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  });

  test('result revision helper stays request-specific', () => {
    const snapshot = {
      scope: { profileSlug: PROFILE, role: 'student' as const },
      units: [],
      scenarios: [],
      banners: [],
      results: [
        {
          sessionSlug: SESSION,
          available: true,
          finalized: true,
          revision: 'r1',
        },
      ],
    };
    expect(
      accessSnapshotRevision(snapshot, { resultSlugs: [SESSION] }),
    ).not.toBe(accessSnapshotRevision(snapshot, { resultSlugs: [] }));
  });
});
