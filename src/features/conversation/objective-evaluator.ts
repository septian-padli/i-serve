import type {
  ObjectiveEvidenceRef,
  ObjectiveSignal,
  ObjectiveSignalStatus,
} from '../../infrastructure/ai/live/objective-tool';
import type { ActivatedConversationContext } from './session-lifecycle';

export type ObjectiveStatus = 'pending' | 'met' | 'unknown';
export const OBJECTIVE_STATE_SCHEMA_VERSION = 2;

export interface ObjectiveEntry {
  key: string;
  status: ObjectiveStatus;
  required: boolean;
  verifiedFactKeys: string[];
}

export interface PersistedObjectiveOutcomes {
  objectives: Array<{ key: string; status: ObjectiveStatus }>;
  events: ObjectiveEvidenceRef[];
}

export interface ObjectiveEvaluationResult {
  accepted: boolean;
  changed: boolean;
  statusChanged: boolean;
  objectives: Array<{ key: string; status: ObjectiveStatus }>;
  allRequiredMet: boolean;
  persistedOutcomes: PersistedObjectiveOutcomes;
  invalidatedKeys: string[];
}

interface InternalObjectiveEntry extends ObjectiveEntry {
  hasUnsealedVerifiedFact: boolean;
}

type ObjectiveConfig = ActivatedConversationContext['config'];

function isObjectiveStatus(value: unknown): value is ObjectiveStatus {
  return value === 'pending' || value === 'met' || value === 'unknown';
}

function isSignalStatus(value: unknown): value is ObjectiveSignalStatus {
  return value === 'met' || value === 'unknown';
}

export function objectiveStateStorageKey(ref: ObjectiveEvidenceRef): string {
  return `${ref.eventKey}\u0000${ref.outcomeKey}`;
}

function parseStoredRefs(value: unknown): ObjectiveEvidenceRef[] {
  if (!Array.isArray(value)) return [];
  const refs: ObjectiveEvidenceRef[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    if (
      typeof record.eventKey === 'string' &&
      record.eventKey.length > 0 &&
      typeof record.outcomeKey === 'string' &&
      record.outcomeKey.length > 0
    ) {
      refs.push({
        eventKey: record.eventKey,
        outcomeKey: record.outcomeKey,
      });
    }
  }
  return refs;
}

/**
 * Server-owned validator for scenario simulation events and objective states.
 * Provider signals are treated as candidates only and validated strictly against
 * the sealed `objective_rules`, `simulation_events`, and `simulation_facts`.
 *
 * State changes are atomic from the caller's point of view: rejected signals
 * leave state untouched, and callers can clone a candidate evaluator, persist
 * its snapshot, then adopt the clone only after database confirmation.
 */
interface EventOutcomeFacts {
  factKeys: string[];
  invalidatesFactKeys: string[];
}

export class ConversationObjectiveEvaluator {
  private readonly entries = new Map<string, InternalObjectiveEntry>();
  private readonly eventOutcomeMap = new Map<
    string,
    Map<string, EventOutcomeFacts>
  >();
  private readonly factKeys: Set<string>;
  private readonly acceptedEvents = new Map<string, ObjectiveEvidenceRef>();
  private readonly eventSequenceByKey = new Map<string, number>();
  private readonly latestChangeSequenceByFact = new Map<string, number>();
  private nextEventSequence = 0;

  constructor(
    config: ObjectiveConfig,
    initialOutcomes: Record<string, unknown> | null,
  ) {
    this.factKeys = new Set(Object.keys(config.simulationFacts ?? {}));

    for (const rule of config.objectiveRules ?? []) {
      const key = rule.objectiveKey ?? rule.key;
      if (typeof key !== 'string' || key.length === 0) continue;
      if (this.entries.has(key)) continue;
      const verifiedFactKeys = Array.isArray(rule.verifiedFactKeys)
        ? rule.verifiedFactKeys.filter(
            (factKey): factKey is string =>
              typeof factKey === 'string' && factKey.length > 0,
          )
        : [];
      this.entries.set(key, {
        key,
        status: 'pending',
        required: rule.required === true,
        verifiedFactKeys,
        hasUnsealedVerifiedFact: verifiedFactKeys.some(
          (factKey) => !this.factKeys.has(factKey),
        ),
      });
    }

    for (const simEvent of config.simulationEvents ?? []) {
      if (
        !simEvent ||
        typeof simEvent.key !== 'string' ||
        !Array.isArray(simEvent.outcomes)
      ) {
        continue;
      }
      const outcomes = new Map<string, EventOutcomeFacts>();
      for (const outcome of simEvent.outcomes) {
        if (
          !outcome ||
          typeof outcome.key !== 'string' ||
          !Array.isArray(outcome.factKeys)
        ) {
          continue;
        }
        const factKeys = outcome.factKeys.filter(
          (factKey): factKey is string =>
            typeof factKey === 'string' && factKey.length > 0,
        );
        const invalidatesFactKeys = Array.isArray(outcome.invalidatesFactKeys)
          ? outcome.invalidatesFactKeys.filter(
              (factKey): factKey is string =>
                typeof factKey === 'string' && factKey.length > 0,
            )
          : [];
        outcomes.set(outcome.key, {
          factKeys,
          invalidatesFactKeys: invalidatesFactKeys.filter((factKey) =>
            factKeys.includes(factKey),
          ),
        });
      }
      this.eventOutcomeMap.set(simEvent.key, outcomes);
    }

    this.loadInitialOutcomes(initialOutcomes);
  }

  private eventOutcomeFacts(ref: ObjectiveEvidenceRef): string[] {
    return (
      this.eventOutcomeMap.get(ref.eventKey)?.get(ref.outcomeKey)?.factKeys ??
      []
    );
  }

  private recordAcceptedEvent(ref: ObjectiveEvidenceRef): number | null {
    const key = objectiveStateStorageKey(ref);
    if (this.acceptedEvents.has(key)) return null;
    const sequence = (this.nextEventSequence += 1);
    this.acceptedEvents.set(key, ref);
    this.eventSequenceByKey.set(key, sequence);
    const outcome = this.eventOutcomeMap.get(ref.eventKey)?.get(ref.outcomeKey);
    for (const factKey of outcome?.invalidatesFactKeys ?? []) {
      this.latestChangeSequenceByFact.set(factKey, sequence);
    }
    return sequence;
  }

  private loadInitialOutcomes(initialOutcomes: unknown): void {
    if (
      !initialOutcomes ||
      typeof initialOutcomes !== 'object' ||
      Array.isArray(initialOutcomes)
    ) {
      return;
    }
    const record = initialOutcomes as Record<string, unknown>;
    if (Array.isArray(record.objectives)) {
      for (const item of record.objectives) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const entry = item as Record<string, unknown>;
        if (typeof entry.key !== 'string' || !isObjectiveStatus(entry.status)) {
          continue;
        }
        const target = this.entries.get(entry.key);
        if (target) target.status = entry.status;
      }
      for (const ref of parseStoredRefs(record.events)) {
        if (this.validateSimulationEvent(ref.eventKey, ref.outcomeKey)) {
          this.recordAcceptedEvent(ref);
        }
      }
      return;
    }
    // Legacy schemaVersion 1: flat { objectiveKey: status } map.
    for (const [key, rawStatus] of Object.entries(record)) {
      const target = this.entries.get(key);
      if (target && isObjectiveStatus(rawStatus)) {
        target.status = rawStatus;
      }
    }
  }

  clone(): ConversationObjectiveEvaluator {
    const copy = Object.create(
      ConversationObjectiveEvaluator.prototype,
    ) as ConversationObjectiveEvaluator;
    Object.assign(copy, {
      entries: new Map(
        [...this.entries.entries()].map(([key, entry]) => [
          key,
          { ...entry, verifiedFactKeys: [...entry.verifiedFactKeys] },
        ]),
      ),
      eventOutcomeMap: new Map(
        [...this.eventOutcomeMap.entries()].map(([key, outcomes]) => [
          key,
          new Map(
            [...outcomes.entries()].map(([outcomeKey, facts]) => [
              outcomeKey,
              {
                factKeys: [...facts.factKeys],
                invalidatesFactKeys: [...facts.invalidatesFactKeys],
              },
            ]),
          ),
        ]),
      ),
      factKeys: new Set(this.factKeys),
      acceptedEvents: new Map(
        [...this.acceptedEvents.entries()].map(([key, ref]) => [
          key,
          { ...ref },
        ]),
      ),
      eventSequenceByKey: new Map(this.eventSequenceByKey),
      latestChangeSequenceByFact: new Map(this.latestChangeSequenceByFact),
      nextEventSequence: this.nextEventSequence,
    });
    return copy;
  }

  applyObjectiveSignal(signal: ObjectiveSignal): ObjectiveEvaluationResult {
    if (
      !signal ||
      typeof signal !== 'object' ||
      typeof signal.objectiveKey !== 'string' ||
      !isSignalStatus(signal.status)
    ) {
      return this.snapshot(false, false);
    }
    const entry = this.entries.get(signal.objectiveKey);
    if (!entry) {
      return this.snapshot(false, false);
    }

    const evidence: ObjectiveEvidenceRef[] = [];
    if (signal.evidence !== undefined) {
      if (!Array.isArray(signal.evidence)) {
        return this.snapshot(false, false);
      }
      for (const ref of signal.evidence) {
        if (
          !ref ||
          typeof ref !== 'object' ||
          typeof ref.eventKey !== 'string' ||
          typeof ref.outcomeKey !== 'string' ||
          !this.validateSimulationEvent(ref.eventKey, ref.outcomeKey)
        ) {
          return this.snapshot(false, false);
        }
        evidence.push({ eventKey: ref.eventKey, outcomeKey: ref.outcomeKey });
      }
    }

    const beforeStatuses = this.statusMap();

    if (signal.status === 'unknown') {
      if (entry.status === 'met') {
        return this.snapshot(false, false);
      }
      entry.status = 'unknown';
      const statusChanged = this.statusesDiffer(beforeStatuses);
      return this.snapshot(true, statusChanged, statusChanged);
    }

    if (entry.hasUnsealedVerifiedFact) {
      return this.snapshot(false, false);
    }
    for (const ref of evidence) {
      if (!this.acceptedEvents.has(objectiveStateStorageKey(ref))) {
        return this.snapshot(false, false);
      }
    }
    if (entry.verifiedFactKeys.length > 0) {
      const evidenceSequences = new Map<string, number>();
      for (const ref of evidence) {
        const sequence = this.eventSequenceByKey.get(
          objectiveStateStorageKey(ref),
        );
        if (sequence !== undefined) {
          evidenceSequences.set(objectiveStateStorageKey(ref), sequence);
        }
      }
      for (const factKey of entry.verifiedFactKeys) {
        const coveringSequences = evidence
          .filter((ref) => this.eventOutcomeFacts(ref).includes(factKey))
          .map((ref) => evidenceSequences.get(objectiveStateStorageKey(ref)))
          .filter((sequence): sequence is number => sequence !== undefined);
        // The objective requires recorded server event evidence.
        if (coveringSequences.length === 0) {
          return this.snapshot(false, false);
        }
        // A materially changed dependency requires a confirming event that
        // occurred strictly after the latest change, not stale proof replay.
        const latestChange = this.latestChangeSequenceByFact.get(factKey);
        if (
          latestChange !== undefined &&
          !coveringSequences.some((sequence) => sequence > latestChange)
        ) {
          return this.snapshot(false, false);
        }
      }
    }

    entry.status = 'met';
    const statusChanged = this.statusesDiffer(beforeStatuses);
    return this.snapshot(true, statusChanged, statusChanged);
  }

  /**
   * Records a candidate simulation event outcome after deterministic validation
   * against sealed events/facts. Occurrences update the server ledger and may
   * invalidate dependent `met` objectives before any objective signal can use them.
   */
  recordSimulationEvent(
    eventKey: string,
    outcomeKey: string,
  ): ObjectiveEvaluationResult {
    if (!this.validateSimulationEvent(eventKey, outcomeKey)) {
      return this.snapshot(false, false);
    }
    const ref = { eventKey, outcomeKey };
    const beforeStatuses = this.statusMap();
    if (this.recordAcceptedEvent(ref) === null) {
      return this.snapshot(true, false, false);
    }
    const invalidatesFactKeys =
      this.eventOutcomeMap.get(eventKey)?.get(outcomeKey)
        ?.invalidatesFactKeys ?? [];
    const invalidatedKeys: string[] = [];
    for (const other of this.entries.values()) {
      if (other.status !== 'met') continue;
      if (
        invalidatesFactKeys.length > 0 &&
        other.verifiedFactKeys.some((factKey) =>
          invalidatesFactKeys.includes(factKey),
        )
      ) {
        other.status = 'pending';
        invalidatedKeys.push(other.key);
      }
    }
    const statusChanged =
      invalidatedKeys.length > 0 || this.statusesDiffer(beforeStatuses);
    return this.snapshot(true, true, statusChanged, invalidatedKeys);
  }

  private statusMap(): Map<string, ObjectiveStatus> {
    return new Map(
      [...this.entries.values()].map((entry) => [entry.key, entry.status]),
    );
  }

  private statusesDiffer(before: Map<string, ObjectiveStatus>): boolean {
    if (before.size !== this.entries.size) return true;
    for (const entry of this.entries.values()) {
      if (before.get(entry.key) !== entry.status) return true;
    }
    return false;
  }

  validateSimulationEvent(eventKey: string, outcomeKey: string): boolean {
    const outcomes = this.eventOutcomeMap.get(eventKey);
    if (!outcomes) return false;
    const outcome = outcomes.get(outcomeKey);
    if (!outcome) return false;
    return (
      outcome.factKeys.every((factKey) => this.factKeys.has(factKey)) &&
      outcome.invalidatesFactKeys.every((factKey) =>
        outcome.factKeys.includes(factKey),
      )
    );
  }

  snapshot(
    accepted = true,
    changed = false,
    statusChanged = false,
    invalidatedKeys: string[] = [],
  ): ObjectiveEvaluationResult {
    const objectives: Array<{ key: string; status: ObjectiveStatus }> = [];
    let hasRequired = false;
    let allRequiredMet = true;

    for (const entry of this.entries.values()) {
      objectives.push({ key: entry.key, status: entry.status });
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
      statusChanged,
      objectives,
      allRequiredMet: hasRequired && allRequiredMet,
      persistedOutcomes: {
        objectives,
        events: [...this.acceptedEvents.values()].map((ref) => ({ ...ref })),
      },
      invalidatedKeys,
    };
  }
}
