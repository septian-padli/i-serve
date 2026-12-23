export interface VerifiedFactDependencyIssue {
  code: string;
  path: string;
  message: string;
}

function collectFactKeys(raw: unknown): Set<string> {
  const keys = new Set<string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const key = (item as Record<string, unknown>).key;
        if (typeof key === 'string' && key.length > 0) keys.add(key);
      }
    }
    return keys;
  }
  if (raw && typeof raw === 'object') {
    for (const key of Object.keys(raw as Record<string, unknown>)) {
      if (key === 'schemaVersion' || key.length === 0) continue;
      keys.add(key);
    }
  }
  return keys;
}

function collectEventOutcomeFactKeys(raw: unknown): Set<string> {
  const keys = new Set<string>();
  if (!Array.isArray(raw)) return keys;
  for (const event of raw) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) continue;
    const outcomes = (event as Record<string, unknown>).outcomes;
    if (!Array.isArray(outcomes)) continue;
    for (const outcome of outcomes) {
      if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome)) {
        continue;
      }
      const factKeys = (outcome as Record<string, unknown>).factKeys;
      if (!Array.isArray(factKeys)) continue;
      for (const factKey of factKeys) {
        if (typeof factKey === 'string' && factKey.length > 0) {
          keys.add(factKey);
        }
      }
    }
  }
  return keys;
}

/**
 * Ensures every declared objective verification dependency names a sealed
 * simulation fact that at least one sealed simulation-event outcome can verify.
 */
export function verifiedFactDependencyIssues(input: {
  simulationFacts: unknown;
  simulationEvents: unknown;
  objectiveRules: unknown;
}): VerifiedFactDependencyIssue[] {
  if (!Array.isArray(input.objectiveRules)) return [];
  const facts = collectFactKeys(input.simulationFacts);
  const offeredByEvents = collectEventOutcomeFactKeys(input.simulationEvents);
  const issues: VerifiedFactDependencyIssue[] = [];
  input.objectiveRules.forEach((rule, index) => {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return;
    const verifiedFactKeys = (rule as Record<string, unknown>).verifiedFactKeys;
    if (!Array.isArray(verifiedFactKeys)) return;
    for (const factKey of verifiedFactKeys) {
      if (typeof factKey !== 'string' || factKey.length === 0) continue;
      if (!facts.has(factKey)) {
        issues.push({
          code: 'UNSEALED_VERIFIED_FACT',
          path: `configuration.objectiveRules.${index}.verifiedFactKeys`,
          message: `verifiedFactKeys references unknown simulation fact "${factKey}"`,
        });
      } else if (!offeredByEvents.has(factKey)) {
        issues.push({
          code: 'UNVERIFIED_OBJECTIVE_FACT',
          path: `configuration.objectiveRules.${index}.verifiedFactKeys`,
          message: `verifiedFactKeys fact "${factKey}" has no simulation event outcome`,
        });
      }
    }
  });
  return issues;
}
