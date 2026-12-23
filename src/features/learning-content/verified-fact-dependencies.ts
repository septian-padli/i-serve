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

function collectEventKeys(raw: unknown): Set<string> {
  const keys = new Set<string>();
  if (!Array.isArray(raw)) return keys;
  for (const event of raw) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) continue;
    const key = (event as Record<string, unknown>).key;
    if (typeof key === 'string' && key.length > 0) keys.add(key);
  }
  return keys;
}

function prerequisiteIssues(input: {
  path: string;
  eventKey: string;
  requiresEventKeys: unknown;
  requiresFactKeys: unknown;
  events: Set<string>;
  facts: Set<string>;
  offeredByEvents: Set<string>;
}): VerifiedFactDependencyIssue[] {
  const issues: VerifiedFactDependencyIssue[] = [];
  if (Array.isArray(input.requiresEventKeys)) {
    for (const requiredKey of input.requiresEventKeys) {
      if (typeof requiredKey !== 'string' || requiredKey.length === 0) {
        continue;
      }
      if (requiredKey === input.eventKey) {
        issues.push({
          code: 'SELF_REQUIRED_SIMULATION_EVENT',
          path: `${input.path}.requiresEventKeys`,
          message: `simulation event "${input.eventKey}" cannot require itself`,
        });
      } else if (!input.events.has(requiredKey)) {
        issues.push({
          code: 'UNKNOWN_REQUIRED_SIMULATION_EVENT',
          path: `${input.path}.requiresEventKeys`,
          message: `requiresEventKeys references unknown simulation event "${requiredKey}"`,
        });
      }
    }
  }
  if (Array.isArray(input.requiresFactKeys)) {
    for (const factKey of input.requiresFactKeys) {
      if (typeof factKey !== 'string' || factKey.length === 0) continue;
      if (!input.facts.has(factKey)) {
        issues.push({
          code: 'UNSEALED_REQUIRED_FACT',
          path: `${input.path}.requiresFactKeys`,
          message: `requiresFactKeys references unknown simulation fact "${factKey}"`,
        });
      } else if (!input.offeredByEvents.has(factKey)) {
        issues.push({
          code: 'UNVERIFIED_REQUIRED_FACT',
          path: `${input.path}.requiresFactKeys`,
          message: `requiresFactKeys fact "${factKey}" has no simulation event outcome`,
        });
      }
    }
  }
  return issues;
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
  const facts = collectFactKeys(input.simulationFacts);
  const offeredByEvents = collectEventOutcomeFactKeys(input.simulationEvents);
  const events = collectEventKeys(input.simulationEvents);
  const issues: VerifiedFactDependencyIssue[] = [];

  if (Array.isArray(input.simulationEvents)) {
    input.simulationEvents.forEach((event, index) => {
      if (!event || typeof event !== 'object' || Array.isArray(event)) return;
      const record = event as Record<string, unknown>;
      const eventKey =
        typeof record.key === 'string' && record.key.length > 0
          ? record.key
          : `event-${index}`;
      const basePath = `configuration.simulationEvents.${index}`;
      issues.push(
        ...prerequisiteIssues({
          path: basePath,
          eventKey,
          requiresEventKeys: record.requiresEventKeys,
          requiresFactKeys: record.requiresFactKeys,
          events,
          facts,
          offeredByEvents,
        }),
      );
      if (!Array.isArray(record.outcomes)) return;
      record.outcomes.forEach((outcome, outcomeIndex) => {
        if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome)) {
          return;
        }
        const outcomeRecord = outcome as Record<string, unknown>;
        issues.push(
          ...prerequisiteIssues({
            path: `${basePath}.outcomes.${outcomeIndex}`,
            eventKey,
            requiresEventKeys: outcomeRecord.requiresEventKeys,
            requiresFactKeys: outcomeRecord.requiresFactKeys,
            events,
            facts,
            offeredByEvents,
          }),
        );
      });
    });
  }

  if (!Array.isArray(input.objectiveRules)) return issues;
  let closingCount = 0;
  input.objectiveRules.forEach((rule, index) => {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return;
    const record = rule as Record<string, unknown>;
    if (record.closing === true) {
      closingCount += 1;
      if (record.required !== true) {
        issues.push({
          code: 'CLOSING_OBJECTIVE_OPTIONAL',
          path: `configuration.objectiveRules.${index}.closing`,
          message: 'closing objective must be required=true',
        });
      }
    }
    const verifiedFactKeys = record.verifiedFactKeys;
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
  if (closingCount > 1) {
    issues.push({
      code: 'MULTIPLE_CLOSING_OBJECTIVES',
      path: 'configuration.objectiveRules',
      message: 'at most one closing objective may be configured',
    });
  }
  return issues;
}
