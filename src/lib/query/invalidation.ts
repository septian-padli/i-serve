import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { keys } from './keys';

export interface QueryScope {
  readonly profileSlug: string;
  readonly role: 'student' | 'lecturer';
}

export type InvalidationResource =
  | 'unit'
  | 'scenario'
  | 'catalog'
  | 'banner'
  | 'student-progress'
  | 'student-history'
  | 'result'
  | 'lecturer-units'
  | 'lecturer-unit'
  | 'lecturer-scenario'
  | 'lecturer-results'
  | 'lecturer-users'
  | 'lecturer-user'
  | 'lecturer-banners'
  | 'lecturer-statistics'
  | 'lecturer-lookups'
  | 'student-results';

export interface InvalidationTarget {
  readonly resource: InvalidationResource;
  readonly unitSlug?: string;
  readonly scenarioSlug?: string;
  readonly userSlug?: string;
  readonly sessionSlug?: string;
}

/**
 * Maps a logical mutation dependency to the exact scoped key prefixes that
 * must be removed (denial/revocation) or invalidated/refetched (mutation).
 * Aliases are included deliberately: aggregate catalog/projection views must
 * never retain a stale copy of a revoked or mutated resource.
 */
export function keyPrefixesForTarget(
  scope: QueryScope,
  target: InvalidationTarget,
): QueryKey[] {
  const p = scope.profileSlug;
  const role = scope.role;
  const student = role === 'student';
  const prefixes: QueryKey[] = [];
  const add = (key: QueryKey) => prefixes.push(key);

  switch (target.resource) {
    case 'unit': {
      if (target.unitSlug) {
        add(keys.byResource(p, role, 'unit', target.unitSlug));
        add(keys.byResource(p, role, 'scenario', target.unitSlug));
      } else {
        add(keys.byResource(p, role, 'unit'));
        add(keys.byResource(p, role, 'scenario'));
      }
      add(keys.byResource(p, role, 'unit-lookup'));
      add(keys.byResource(p, role, 'catalog'));
      add(keys.byResource(p, role, 'dashboard-projection'));
      if (student) add(keys.byResource(p, role, 'dashboard'));
      break;
    }
    case 'scenario': {
      if (target.unitSlug && target.scenarioSlug) {
        add(
          keys.byResource(
            p,
            role,
            'scenario',
            target.unitSlug,
            target.scenarioSlug,
          ),
        );
      } else if (target.unitSlug) {
        add(keys.byResource(p, role, 'scenario', target.unitSlug));
      } else {
        add(keys.byResource(p, role, 'scenario'));
      }
      add(keys.byResource(p, role, 'catalog'));
      if (target.unitSlug) {
        add(keys.byResource(p, role, 'unit', target.unitSlug));
      } else {
        add(keys.byResource(p, role, 'unit'));
        add(keys.byResource(p, role, 'unit-lookup'));
      }
      if (student) add(keys.byResource(p, role, 'dashboard-projection'));
      break;
    }
    case 'catalog': {
      add(keys.byResource(p, role, 'catalog'));
      add(keys.byResource(p, role, 'unit'));
      add(keys.byResource(p, role, 'unit-lookup'));
      add(keys.byResource(p, role, 'scenario'));
      add(keys.byResource(p, role, 'dashboard-projection'));
      break;
    }
    case 'banner': {
      add(keys.byResource(p, 'student', 'banners'));
      add(keys.byResource(p, 'lecturer', 'banners'));
      break;
    }
    case 'student-progress': {
      add(keys.byResource(p, 'student', 'dashboard'));
      add(keys.byResource(p, 'student', 'dashboard-projection'));
      add(keys.byResource(p, 'student', 'history'));
      add(keys.byResource(p, 'student', 'result-summary'));
      break;
    }
    case 'student-history': {
      add(keys.byResource(p, 'student', 'history'));
      add(keys.byResource(p, 'student', 'dashboard'));
      add(keys.byResource(p, 'student', 'dashboard-projection'));
      break;
    }
    case 'student-results': {
      add(keys.byResource(p, 'student', 'result-summary'));
      add(keys.byResource(p, 'student', 'history'));
      add(keys.byResource(p, 'student', 'dashboard'));
      add(keys.byResource(p, 'student', 'dashboard-projection'));
      break;
    }
    case 'result': {
      if (target.sessionSlug) {
        add(keys.byResource(p, role, 'result-summary', target.sessionSlug));
      } else {
        add(keys.byResource(p, role, 'result-summary'));
      }
      add(keys.byResource(p, role, 'history'));
      add(keys.byResource(p, role, 'dashboard'));
      add(keys.byResource(p, role, 'dashboard-projection'));
      add(keys.byResource(p, role, 'results'));
      add(keys.byResource(p, role, 'user-results'));
      add(keys.byResource(p, role, 'pilot-statistics'));
      add(keys.byResource(p, role, 'unit-statistics'));
      add(keys.byResource(p, role, 'unit-statistics-batch'));
      break;
    }
    case 'lecturer-units': {
      add(keys.byResource(p, 'lecturer', 'units'));
      add(keys.byResource(p, 'lecturer', 'lookup-units'));
      add(keys.byResource(p, 'lecturer', 'lookup-scenarios'));
      add(keys.byResource(p, 'lecturer', 'unit-statistics'));
      add(keys.byResource(p, 'lecturer', 'unit-statistics-batch'));
      if (target.unitSlug) {
        add(keys.byResource(p, 'lecturer', 'unit', target.unitSlug));
        add(keys.byResource(p, 'lecturer', 'unit-scenarios', target.unitSlug));
      } else {
        add(keys.byResource(p, 'lecturer', 'unit'));
        add(keys.byResource(p, 'lecturer', 'unit-scenarios'));
      }
      // Available-content aliases within the current scope (e.g. student
      // aliases only exist in a student client, but keep the mapping exact).
      add(keys.byResource(p, 'student', 'unit'));
      add(keys.byResource(p, 'student', 'catalog'));
      add(keys.byResource(p, 'student', 'scenario'));
      break;
    }
    case 'lecturer-unit': {
      add(
        target.unitSlug
          ? keys.byResource(p, 'lecturer', 'unit', target.unitSlug)
          : keys.byResource(p, 'lecturer', 'unit'),
      );
      add(keys.byResource(p, 'lecturer', 'units'));
      add(keys.byResource(p, 'lecturer', 'lookup-units'));
      add(keys.byResource(p, 'lecturer', 'unit-statistics'));
      add(keys.byResource(p, 'lecturer', 'unit-statistics-batch'));
      // Available-content aliases in the current scope.
      if (target.unitSlug) {
        add(keys.byResource(p, 'student', 'unit', target.unitSlug));
      } else {
        add(keys.byResource(p, 'student', 'unit'));
      }
      add(keys.byResource(p, 'student', 'unit-lookup'));
      add(keys.byResource(p, 'student', 'catalog'));
      break;
    }
    case 'lecturer-scenario': {
      if (target.unitSlug && target.scenarioSlug) {
        add(
          keys.byResource(
            p,
            'lecturer',
            'scenario',
            target.unitSlug,
            target.scenarioSlug,
          ),
        );
        add(
          keys.byResource(
            p,
            'student',
            'scenario',
            target.unitSlug,
            target.scenarioSlug,
          ),
        );
      } else if (target.unitSlug) {
        add(keys.byResource(p, 'lecturer', 'scenario', target.unitSlug));
        add(keys.byResource(p, 'student', 'scenario', target.unitSlug));
      } else {
        add(keys.byResource(p, 'lecturer', 'scenario'));
        add(keys.byResource(p, 'student', 'scenario'));
      }
      add(keys.byResource(p, 'lecturer', 'unit-scenarios'));
      add(keys.byResource(p, 'lecturer', 'lookup-scenarios'));
      add(keys.byResource(p, 'lecturer', 'units'));
      add(keys.byResource(p, 'lecturer', 'unit'));
      add(keys.byResource(p, 'lecturer', 'unit-statistics'));
      add(keys.byResource(p, 'lecturer', 'unit-statistics-batch'));
      add(keys.byResource(p, 'student', 'catalog'));
      if (target.unitSlug) {
        add(keys.byResource(p, 'student', 'unit', target.unitSlug));
      }
      break;
    }
    case 'lecturer-results': {
      add(keys.byResource(p, 'lecturer', 'results'));
      add(keys.byResource(p, 'lecturer', 'result-summary'));
      add(keys.byResource(p, 'lecturer', 'user-results'));
      add(keys.byResource(p, 'lecturer', 'pilot-statistics'));
      add(keys.byResource(p, 'lecturer', 'unit-statistics'));
      add(keys.byResource(p, 'lecturer', 'unit-statistics-batch'));
      break;
    }
    case 'lecturer-users': {
      add(keys.byResource(p, 'lecturer', 'users'));
      add(keys.byResource(p, 'lecturer', 'lookup-students'));
      add(keys.byResource(p, 'lecturer', 'results'));
      add(keys.byResource(p, 'lecturer', 'user-results'));
      add(keys.byResource(p, 'lecturer', 'pilot-statistics'));
      if (target.userSlug) {
        add(keys.byResource(p, 'lecturer', 'user', target.userSlug));
        add(keys.byResource(p, 'lecturer', 'user-results', target.userSlug));
      }
      break;
    }
    case 'lecturer-user': {
      add(
        target.userSlug
          ? keys.byResource(p, 'lecturer', 'user', target.userSlug)
          : keys.byResource(p, 'lecturer', 'user'),
      );
      add(keys.byResource(p, 'lecturer', 'users'));
      add(keys.byResource(p, 'lecturer', 'lookup-students'));
      add(keys.byResource(p, 'lecturer', 'results'));
      add(keys.byResource(p, 'lecturer', 'pilot-statistics'));
      break;
    }
    case 'lecturer-banners': {
      add(keys.byResource(p, 'lecturer', 'banners'));
      add(keys.byResource(p, 'student', 'banners'));
      break;
    }
    case 'lecturer-statistics': {
      add(keys.byResource(p, 'lecturer', 'unit-statistics'));
      add(keys.byResource(p, 'lecturer', 'unit-statistics-batch'));
      add(keys.byResource(p, 'lecturer', 'pilot-statistics'));
      add(keys.byResource(p, 'lecturer', 'results'));
      add(keys.byResource(p, 'lecturer', 'dashboard'));
      break;
    }
    case 'lecturer-lookups': {
      add(keys.byResource(p, 'lecturer', 'lookup-units'));
      add(keys.byResource(p, 'lecturer', 'lookup-students'));
      add(keys.byResource(p, 'lecturer', 'lookup-scenarios'));
      break;
    }
  }
  return dedupePrefixes(prefixes);
}

function containsPrefix(parent: QueryKey, child: QueryKey): boolean {
  if (parent.length > child.length) return false;
  return parent.every((part, index) => {
    const candidate = child[index];
    if (part === '*') return true;
    return JSON.stringify(part) === JSON.stringify(candidate);
  });
}

function dedupePrefixes(prefixes: QueryKey[]): QueryKey[] {
  const result: QueryKey[] = [];
  for (const key of prefixes) {
    if (result.some((existing) => containsPrefix(existing, key))) continue;
    for (let i = result.length - 1; i >= 0; i -= 1) {
      if (containsPrefix(key, result[i])) result.splice(i, 1);
    }
    result.push(key);
  }
  return result;
}

/** Evicts (removes) matching entries immediately; used for denial/revocation. */
export function evictTargets(
  client: QueryClient,
  scope: QueryScope,
  targets: ReadonlyArray<InvalidationTarget>,
): void {
  for (const target of targets) {
    for (const queryKey of keyPrefixesForTarget(scope, target)) {
      const parts = queryKey.filter((part) => part !== '*');
      void client.cancelQueries({ queryKey: parts });
      client.removeQueries({ queryKey: parts });
    }
  }
}

/** Invalidates matching active caches after an authoritative mutation success. */
export async function invalidateTargets(
  client: QueryClient,
  scope: QueryScope,
  targets: ReadonlyArray<InvalidationTarget>,
): Promise<void> {
  const errors: unknown[] = [];
  for (const target of targets) {
    for (const queryKey of keyPrefixesForTarget(scope, target)) {
      const parts = queryKey.filter((part) => part !== '*');
      try {
        await client.invalidateQueries({ queryKey: parts });
      } catch (error) {
        errors.push(error);
      }
    }
  }
  // Invalidation errors propagate to callers that await; UI should not treat
  // a refetch failure as a failed authoritative mutation.
  if (errors.length > 0) {
    console.warn('cache invalidation refetch failed', errors.length);
  }
}
