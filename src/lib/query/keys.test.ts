import { describe, expect, test } from 'bun:test';
import { keys } from './keys';

const historyFilters = {
  search: 'menu',
  activityFilter: 'all',
  statusFilter: 'all',
  unitFilter: 'all',
} as const;

const resultsQuery = {
  page: 1,
  pageSize: 20,
  sort: 'createdAt',
  direction: 'desc',
} as const;

describe('scoped query keys', () => {
  test('dashboard and result keys separate accounts', () => {
    expect(keys.studentDashboard('student-a')).not.toEqual(
      keys.studentDashboard('student-b'),
    );
    expect(keys.studentHistory('student-a', historyFilters)).not.toEqual(
      keys.studentHistory('student-b', historyFilters),
    );
    expect(keys.studentResultSummary('student-a', 'ses-1')).not.toEqual(
      keys.studentResultSummary('student-b', 'ses-1'),
    );
    expect(
      keys.lecturerDashboard('lecturer-a', '2026-01-01', '2026-01-02'),
    ).not.toEqual(
      keys.lecturerDashboard('lecturer-b', '2026-01-01', '2026-01-02'),
    );
    expect(keys.lecturerResults('lecturer-a', resultsQuery)).not.toEqual(
      keys.lecturerResults('lecturer-b', resultsQuery),
    );
    expect(keys.lecturerResult('lecturer-a', 'ses-1')).not.toEqual(
      keys.lecturerResult('lecturer-b', 'ses-1'),
    );
  });

  test('same profile slug cannot reuse student and lecturer resources', () => {
    const profile = 'shared-profile-slug';
    expect(keys.studentDashboard(profile)).not.toEqual(
      keys.lecturerDashboard(profile, '', ''),
    );
    expect(keys.studentHistory(profile, historyFilters)).not.toEqual(
      keys.lecturerResults(profile, resultsQuery),
    );
    expect(keys.studentResultSummary(profile, 'ses-1')).not.toEqual(
      keys.lecturerResultSummary(profile, 'ses-1'),
    );
    expect(keys.scope(profile, 'student')).not.toEqual(
      keys.scope(profile, 'lecturer'),
    );
  });

  test('consent and dashboard keys are scoped and cannot collide across account or role', () => {
    const consentStudentA = keys.byResource('profile-a', 'student', 'consent');
    const consentStudentB = keys.byResource('profile-b', 'student', 'consent');
    const consentLecturerA = keys.byResource(
      'profile-a',
      'lecturer',
      'consent',
    );
    expect(consentStudentA).not.toEqual(consentStudentB);
    expect(consentStudentA).not.toEqual(consentLecturerA);
    expect(consentStudentB).not.toEqual(consentLecturerA);

    const dashboardA = keys.studentDashboard('profile-a');
    const lecturerDashboardA = keys.lecturerDashboard('profile-a', '', '');
    for (const key of [
      consentStudentA,
      consentStudentB,
      consentLecturerA,
      dashboardA,
      lecturerDashboardA,
    ]) {
      const isStudentKey = JSON.stringify(key).includes('"student"');
      const scope = keys.scope(
        JSON.stringify(key).includes('profile-a') ? 'profile-a' : 'profile-b',
        isStudentKey ? 'student' : 'lecturer',
      );
      expect(key.slice(0, scope.length)).toEqual([...scope]);
    }
    expect(consentStudentA.slice(0, 3)).toEqual(
      keys.scope('profile-a', 'student').slice(0, 3),
    );
  });
});
