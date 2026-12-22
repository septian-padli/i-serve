import type { QueryKey } from '@tanstack/react-query';

/**
 * Centralized TanStack Query key factory. Every cached server resource gets
 * exactly one key shape here. Keys are hierarchical so partial invalidation
 * stays precise:
 * - every key starts with account+role scope so cached data can never be
 *   reused across accounts or roles;
 * - `keys.scope(...)` is the prefix for clearing a scope on logout/switch;
 * - `keys.byResource(...)` is the prefix for targeted resource eviction;
 * - canonical resource queries are composed by views instead of duplicating
 *   full payloads across unrelated key shapes.
 * Locale is intentionally NOT part of keys: API responses are locale-free
 * canonical DTOs; translation happens at render time.
 */
export const keys = {
  all: ['iserve'] as const,

  /** Account+role scope prefix; every data key starts with this. */
  scope(profileSlug: string, role: string): QueryKey {
    return [...keys.all, 'scope', profileSlug, role];
  },

  byResource(
    profileSlug: string,
    role: string,
    resource: string,
    ...rest: ReadonlyArray<unknown>
  ): QueryKey {
    return [
      ...keys.scope(profileSlug, role),
      resource,
      ...normalize(rest),
    ] as QueryKey;
  },

  // ---- Student resources -------------------------------------------------
  studentDashboard(profileSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'student', 'dashboard');
  },
  studentDashboardProjection(
    profileSlug: string,
    unitSlugs: readonly string[],
    collectionRevision?: string,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'student',
      'dashboard-projection',
      collectionRevision
        ? {
            slugs: [...unitSlugs].sort().join(','),
            revision: collectionRevision,
          }
        : [...unitSlugs].sort().join(','),
    );
  },
  studentBanners(profileSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'student', 'banners');
  },
  studentUnitLookup(profileSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'student', 'unit-lookup');
  },
  studentCatalogCards(
    profileSlug: string,
    query: {
      page: number;
      pageSize: number;
      search: string;
      sort: 'title' | 'slug';
      direction: 'asc' | 'desc';
    },
  ): QueryKey {
    return keys.byResource(profileSlug, 'student', 'catalog', {
      version: 'cards-v1',
      page: query.page,
      pageSize: query.pageSize,
      search: query.search.trim().toLowerCase(),
      sort: query.sort,
      direction: query.direction,
    });
  },
  publicUnit(profileSlug: string, unitSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'student', 'unit', unitSlug);
  },
  publicScenario(
    profileSlug: string,
    unitSlug: string,
    scenarioSlug: string,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'student',
      'scenario',
      unitSlug,
      scenarioSlug,
    );
  },
  studentHistory(profileSlug: string, filters: HistoryFilters): QueryKey {
    return keys.byResource(profileSlug, 'student', 'history', filters);
  },
  studentResultSummary(profileSlug: string, sessionSlug: string): QueryKey {
    return keys.byResource(
      profileSlug,
      'student',
      'result-summary',
      sessionSlug,
    );
  },

  // ---- Lecturer resources ------------------------------------------------
  lecturerDashboard(profileSlug: string, from: string, to: string): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'dashboard', {
      from,
      to,
    });
  },
  lecturerUnitStatistics(profileSlug: string, unitSlug: string): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'unit-statistics',
      unitSlug,
    );
  },
  lecturerUnitStatisticsBatch(profileSlug: string, slugsKey: string): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'unit-statistics-batch',
      slugsKey,
    );
  },
  lecturerUnits(profileSlug: string, query: ManagementQuery): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'units', query);
  },
  lecturerUnit(profileSlug: string, unitSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'unit', unitSlug);
  },
  lecturerUnitScenarios(
    profileSlug: string,
    unitSlug: string,
    query: ManagementQuery,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'unit-scenarios',
      unitSlug,
      query,
    );
  },
  lecturerScenario(
    profileSlug: string,
    unitSlug: string,
    scenarioSlug: string,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'scenario',
      unitSlug,
      scenarioSlug,
    );
  },
  lecturerLookupUnits(
    profileSlug: string,
    searchKey?: string,
    page?: number,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'lookup-units',
      ...(searchKey ? ['search', searchKey] : []),
      ...(page ? ['page', page] : []),
    );
  },
  lecturerLookupStudents(
    profileSlug: string,
    searchKey?: string,
    page?: number,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'lookup-students',
      ...(searchKey ? ['search', searchKey] : []),
      ...(page ? ['page', page] : []),
    );
  },
  lecturerLookupScenarios(
    profileSlug: string,
    unitSlug: string,
    searchKey?: string,
    page?: number,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'lookup-scenarios',
      unitSlug,
      ...(searchKey ? ['search', searchKey] : []),
      ...(page ? ['page', page] : []),
    );
  },
  lecturerResults(profileSlug: string, query: ManagementQuery): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'results', query);
  },
  lecturerUserResults(
    profileSlug: string,
    userSlug: string,
    query: ManagementQuery,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'user-results',
      userSlug,
      query,
    );
  },
  lecturerResult(profileSlug: string, sessionSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'result', sessionSlug);
  },
  lecturerResultSummary(profileSlug: string, sessionSlug: string): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'result-summary',
      sessionSlug,
    );
  },
  lecturerPilotStatistics(profileSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'pilot-statistics');
  },
  lecturerUsers(profileSlug: string, query: ManagementQuery): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'users', query);
  },
  lecturerUser(profileSlug: string, userSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'user', userSlug);
  },
  lecturerBanners(profileSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'banners');
  },
  lecturerInvitations(profileSlug: string, query: ManagementQuery): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'invitations', query);
  },
};

export interface HistoryFilters {
  readonly search: string;
  readonly activityFilter: string;
  readonly statusFilter: string;
  readonly unitFilter: string;
}

export interface ManagementQuery {
  readonly page: number;
  readonly pageSize: number;
  readonly sort: string;
  readonly direction: string;
  readonly search?: string;
  readonly status?: string;
  readonly role?: string;
  readonly from?: string;
  readonly to?: string;
  readonly unitSlug?: string;
  readonly scenarioSlug?: string;
  readonly activityType?: string;
  readonly interactionStatus?: string;
  readonly assessmentStatus?: string;
  readonly studentSlug?: string;
}

function normalize(rest: ReadonlyArray<unknown>): ReadonlyArray<unknown> {
  return rest.map((part) =>
    part !== null && typeof part === 'object' && !Array.isArray(part)
      ? compactObject(part as Record<string, unknown>)
      : part,
  );
}

function compactObject(
  value: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (v !== undefined && v !== null && v !== '') out[k] = v;
  }
  return out;
}
