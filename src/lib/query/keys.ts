import type { QueryKey } from '@tanstack/react-query';

/**
 * Centralized TanStack Query key factory. Every cached server resource gets
 * exactly one key shape here. Keys are hierarchical so partial invalidation
 * stays precise:
 * - `keys.scope(profile)` prefixes account+role so cached data can never be
 *   reused across accounts or roles.
 * - `keys.all` / `keys.byResource(...)` support scoped invalidation after
 *   mutations and on logout/401/403 cleanup.
 * Locale is intentionally NOT part of keys: API responses are locale-free
 * canonical DTOs; translation happens at render time. Re-add it only when an
 * endpoint starts returning localized payloads.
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
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'student',
      'dashboard-projection',
      [...unitSlugs].sort().join(','),
    );
  },
  studentBanners(): QueryKey {
    return ['iserve', 'resource', 'banners:public'] as QueryKey;
  },
  studentCatalog(
    profileSlug: string,
    page: number,
    search: string,
  ): QueryKey {
    return keys.byResource(profileSlug, 'student', 'catalog', {
      page,
      search,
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
  studentHistory(
    profileSlug: string,
    filters: HistoryFilters,
  ): QueryKey {
    return keys.byResource(profileSlug, 'student', 'history', filters);
  },
  studentResult(profileSlug: string, sessionSlug: string): QueryKey {
    return keys.byResource(
      profileSlug,
      'student',
      'result',
      sessionSlug,
    );
  },

  // ---- Lecturer resources ------------------------------------------------
  lecturerDashboard(
    profileSlug: string,
    from: string,
    to: string,
  ): QueryKey {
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
  lecturerUnitStatisticsBatch(
    profileSlug: string,
    slugsKey: string,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'unit-statistics-batch',
      slugsKey,
    );
  },
  lecturerUnits(
    profileSlug: string,
    query: ManagementQuery,
  ): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'units', query);
  },
  lecturerUnit(
    profileSlug: string,
    unitSlug: string,
  ): QueryKey {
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
  lecturerResults(
    profileSlug: string,
    query: ManagementQuery,
  ): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'results', query);
  },
  lecturerResult(
    profileSlug: string,
    sessionSlug: string,
  ): QueryKey {
    return keys.byResource(
      profileSlug,
      'lecturer',
      'result',
      sessionSlug,
    );
  },
  lecturerPilotStatistics(): QueryKey {
    return ['iserve', 'resource', 'statistics:pilot'] as QueryKey;
  },
  lecturerUsers(
    profileSlug: string,
    query: ManagementQuery,
  ): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'users', query);
  },
  lecturerUser(profileSlug: string, userSlug: string): QueryKey {
    return keys.byResource(profileSlug, 'lecturer', 'user', userSlug);
  },
  lecturerBanners(): QueryKey {
    return ['iserve', 'resource', 'banners:admin'] as QueryKey;
  },
  lecturerInvitations(
    profileSlug: string,
    query: ManagementQuery,
  ): QueryKey {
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
}

function normalize(
  rest: ReadonlyArray<unknown>,
): ReadonlyArray<unknown> {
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
