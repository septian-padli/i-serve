'use client';

import * as React from 'react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  LecturerDashboard,
  type DashboardState,
  type LecturerDashboardData,
  type SyntheticLecturerStudentStat,
  type SyntheticLecturerUnitStat,
} from '@/features/dashboard';
import {
  toSessionSummary,
  useScenarios,
  useSessions,
  useStatistics,
  useUnits,
  useUsers,
  type PrototypeActivityType,
} from '@/features/prototype';
import { LecturerRouteStrip } from './shared';

const AVAILABLE_LECTURER_ROUTES = [
  '/admin',
  '/admin/learning',
  '/admin/learning/create',
  '/admin/users',
  '/admin/results',
  '/admin/settings',
] as const;

export function LecturerOverview({
  initialState = 'ready',
}: {
  initialState?: DashboardState;
}) {
  const { profile, locale } = useProtectedSession();
  const units = useUnits();
  const scenarios = useScenarios();
  const sessions = useSessions();
  const users = useUsers();
  const statistics = useStatistics();
  const [viewState, setViewState] =
    React.useState<DashboardState>(initialState);

  const canonicalToWrapperSlug = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const session of sessions) {
      map.set(session.canonicalSlug, session.slug);
    }
    return map;
  }, [sessions]);

  const userNameBySlug = React.useMemo(() => {
    const map = new Map<
      string,
      { name: string; canonicalSlug: (typeof users)[number]['canonicalSlug'] }
    >();
    for (const user of users) {
      map.set(user.slug, {
        name: user.name,
        canonicalSlug: user.canonicalSlug,
      });
    }
    return map;
  }, [users]);

  const data = React.useMemo<LecturerDashboardData>(() => {
    const unitStatistics: SyntheticLecturerUnitStat[] = units.map((unit) => {
      const unitScenarios = scenarios.filter(
        (scenario) => scenario.unitSlug === unit.slug,
      );
      const unitSessions = sessions.filter(
        (session) => session.unitSlug === unit.slug,
      );
      return {
        isSynthetic: true,
        unitSlug: unit.slug,
        unitTitle: unit.title,
        publicationStatus: unit.status === 'published' ? 'published' : 'draft',
        scenarioCount: unitScenarios.length,
        conversationSessions: unitSessions.filter(
          (session) => session.activityType === 'conversation',
        ).length,
        activitySessions: unitSessions.filter(
          (session) => session.activityType === 'activity',
        ).length,
        vocabFocusSessions: unitSessions.filter(
          (session) => session.activityType === 'vocab_focus',
        ).length,
        href: `/admin/learning/${unit.slug}`,
      };
    });

    const studentStatistics: SyntheticLecturerStudentStat[] = users
      .filter((user) => user.role === 'student')
      .map((student) => {
        const studentSessions = sessions.filter(
          (session) => session.ownerSlug === student.slug,
        );
        const lastTimestamp =
          studentSessions
            .map((session) => session.updatedAt)
            .sort()
            .at(-1) ?? student.updatedAt;
        return {
          isSynthetic: true,
          studentSlug: student.slug,
          studentLabel: student.name,
          conversationSessions: studentSessions.filter(
            (session) => session.activityType === 'conversation',
          ).length,
          activitySessions: studentSessions.filter(
            (session) => session.activityType === 'activity',
          ).length,
          vocabFocusSessions: studentSessions.filter(
            (session) => session.activityType === 'vocab_focus',
          ).length,
          nonScoredSessions: studentSessions.filter(
            (session) => session.finalScore === null,
          ).length,
          lastActivityAt: lastTimestamp,
        };
      });

    const recentActivities = [...sessions]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)
      .map((session) => {
        const studentInfo = userNameBySlug.get(session.ownerSlug);
        return {
          studentSlug:
            studentInfo?.canonicalSlug ?? 'usr-demo-student-synthetic-1',
          studentName: studentInfo?.name ?? session.ownerSlug,
          session: toSessionSummary(session),
        };
      });

    const activityTypes: readonly PrototypeActivityType[] = [
      'conversation',
      'activity',
      'vocab_focus',
    ];

    return {
      fixtureMeta: {
        isSynthetic: true,
        source: 'synthetic_fixture',
        fixtureId: 'lecturer-provider-live',
        persisted: false,
        note: 'Derived from in-memory PrototypeProvider state.',
      },
      overallStatistics: statistics.overall,
      activityStatistics: {
        status: statistics.overall.status,
        activities: activityTypes.map((activityType) => ({
          activityType,
          statistics: statistics.byActivity[activityType],
        })),
      },
      unitStatistics,
      studentStatistics,
      recentActivities,
    };
  }, [scenarios, sessions, statistics, units, userNameBySlug, users]);

  return (
    <div className="space-y-6">
      <LecturerRouteStrip locale={locale} />
      <LecturerDashboard
        profile={profile}
        locale={locale}
        data={viewState === 'empty' ? null : data}
        state={viewState}
        isLoading={viewState === 'loading'}
        error={
          viewState === 'error'
            ? locale === 'id'
              ? 'Pratinjau status galat dasbor dosen.'
              : 'Simulated error state for lecturer dashboard.'
            : null
        }
        onRetry={() => setViewState('ready')}
        availableRoutes={AVAILABLE_LECTURER_ROUTES}
        resolveResultHref={(canonicalSlug) => {
          const wrapperSlug =
            canonicalToWrapperSlug.get(canonicalSlug) ?? canonicalSlug;
          return localeHref(`/admin/results/${wrapperSlug}`, locale);
        }}
      />
    </div>
  );
}
