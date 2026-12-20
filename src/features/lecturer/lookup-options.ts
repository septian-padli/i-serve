import { keys } from '@/lib/query/keys';

export interface ScenarioOption {
  readonly value: string;
  readonly label: string;
}

export interface ScenarioLookupEntry {
  readonly unitSlug: string;
  readonly options: readonly ScenarioOption[];
}

/** Canonical scoped key: scenario options belong to exactly one unit. */
export function scenarioLookupKey(profileSlug: string, unitSlug: string) {
  return keys.lecturerLookupScenarios(profileSlug, unitSlug);
}

/**
 * Scenario options are only shown for the unit they were loaded for. A stale
 * entry from a previous unit selection (or no entry at all) resolves to an
 * empty list rather than leaking the previous unit's scenarios.
 */
export function resolveScenarioOptions(
  unitFilter: string,
  entry: ScenarioLookupEntry | null,
): readonly ScenarioOption[] {
  if (unitFilter === 'all' || !entry || entry.unitSlug !== unitFilter) {
    return [];
  }
  return entry.options;
}
