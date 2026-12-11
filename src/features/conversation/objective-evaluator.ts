import type { ActivatedConversationContext } from './session-lifecycle';

export type ObjectiveStatus = 'pending' | 'met' | 'unknown';

export interface ObjectiveEntry {
  key: string;
  status: ObjectiveStatus;
  required: boolean;
}

export interface ObjectiveEvaluationResult {
  accepted: boolean;
  changed: boolean;
  objectives: Array<{ key: string; status: ObjectiveStatus }>;
  allRequiredMet: boolean;
  persistedOutcomes: Record<string, ObjectiveStatus>;
}

/**
 * Server-owned validator for scenario simulation events and objective states.
 * Provider signals are treated as candidates only and validated strictly against
 * the sealed `objective_rules`, `simulation_events`, and `simulation_facts`.
 */
export class ConversationObjectiveEvaluator {
  private readonly entries = new Map<string, ObjectiveEntry>();
  private readonly eventOutcomeMap = new Map<string, Map<string, string[]>>();
  private readonly factKeys: Set<string>;

  constructor(
    config: ActivatedConversationContext['config'],
    initialOutcomes: Record<string, unknown> | null,
  ) {
    this.factKeys = new Set(Object.keys(config.simulationFacts));

    for (const rule of config.objectiveRules) {
      const key = rule.objectiveKey ?? rule.key;
      if (!key) continue;
      const initialRaw = initialOutcomes?.[key];
      const status: ObjectiveStatus =
        initialRaw === 'met' || initialRaw === 'unknown'
          ? initialRaw
          : 'pending';
      this.entries.set(key, {
        key,
        status,
        required: Boolean(rule.required),
      });
    }

    for (const simEvent of config.simulationEvents) {
      const outcomes = new Map<string, string[]>();
      for (const outcome of simEvent.outcomes) {
        outcomes.set(outcome.key, outcome.factKeys);
      }
      this.eventOutcomeMap.set(simEvent.key, outcomes);
    }
  }

  applyObjectiveSignal(signal: {
    objectiveKey: string;
    status: 'met' | 'unknown';
  }): ObjectiveEvaluationResult {
    const entry = this.entries.get(signal.objectiveKey);
    if (!entry) {
      return this.snapshot(false, false);
    }

    // Do not downgrade an already verified 'met' objective to 'unknown'.
    if (entry.status === 'met' && signal.status === 'unknown') {
      return this.snapshot(false, false);
    }

    const changed = entry.status !== signal.status;
    entry.status = signal.status;
    return this.snapshot(true, changed);
  }

  validateSimulationEvent(eventKey: string, outcomeKey: string): boolean {
    const outcomes = this.eventOutcomeMap.get(eventKey);
    if (!outcomes) return false;
    const requiredFacts = outcomes.get(outcomeKey);
    if (!requiredFacts) return false;
    return requiredFacts.every((factKey) => this.factKeys.has(factKey));
  }

  snapshot(accepted = true, changed = false): ObjectiveEvaluationResult {
    const objectives: Array<{ key: string; status: ObjectiveStatus }> = [];
    const persistedOutcomes: Record<string, ObjectiveStatus> = {};
    let hasRequired = false;
    let allRequiredMet = true;

    for (const entry of this.entries.values()) {
      objectives.push({ key: entry.key, status: entry.status });
      persistedOutcomes[entry.key] = entry.status;
      if (entry.required) {
        hasRequired = true;
        if (entry.status !== 'met') {
          allRequiredMet = false;
        }
      }
    }

    return {
      accepted,
      changed,
      objectives,
      allRequiredMet: hasRequired && allRequiredMet,
      persistedOutcomes,
    };
  }
}
