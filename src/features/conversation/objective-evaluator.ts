import type {
  ObjectiveEvidenceRef,
  ObjectiveSignal,
  ObjectiveSignalStatus,
} from '../../infrastructure/ai/live/objective-tool';
import type { ActivatedConversationContext } from './session-lifecycle';

export type ObjectiveStatus = 'pending' | 'met' | 'unknown';
export const OBJECTIVE_STATE_SCHEMA_VERSION = 3;

export interface ObjectiveEntry {
  key: string;
  status: ObjectiveStatus;
  required: boolean;
  closing: boolean;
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
  closingMet: boolean;
  persistedOutcomes: PersistedObjectiveOutcomes;
  invalidatedKeys: string[];
}

export interface SimulationOperationContext {
  /** True only after the server accepted learner audio on this connection. */
  observedLearnerInteraction: boolean;
  /** Provider tool-message id; prevents same-message event+objective proof. */
  providerMessageId?: number;
}

export interface ObjectiveSignalContext {
  providerMessageId?: number;
}

interface InternalObjectiveEntry extends ObjectiveEntry {
  hasUnsealedVerifiedFact: boolean;
}

interface AcceptedSimulationEvent {
  ref: ObjectiveEvidenceRef;
  providerMessageId?: number;
  sequence: number;
}

interface EventOutcomeFacts {
  factKeys: string[];
  invalidatesFactKeys: string[];
  requiresEventKeys: string[];
  requiresFactKeys: string[];
}

interface SimulationEventDefinition {
  requiresEventKeys: string[];
  requiresFactKeys: string[];
  outcomes: Map<string, EventOutcomeFacts>;
}

type ObjectiveConfig = ActivatedConversationContext['config'];

function isObjectiveStatus(value: unknown): value is ObjectiveStatus {
  return value === 'pending' || value === 'met' || value === 'unknown';
}

function isSignalStatus(value: unknown): value is ObjectiveSignalStatus {
  return value === 'met' || value === 'unknown';
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is string => typeof item === 'string' && item.length > 0,
      )
    : [];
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
 * Server-owned validator for scenario simulation operations and objective
 * states. Provider signals are candidates only. Simulation operations require
 * server-observed learner interaction, sealed scenario prerequisites, one
 * operation per provider message and a strict message boundary before any
 * objective may cite their evidence.
 */
export class ConversationObjectiveEvaluator {
  private readonly entries = new Map<string, InternalObjectiveEntry>();
  private readonly eventDefinitions = new Map<
    string,
    SimulationEventDefinition
  >();
  private readonly factKeys: Set<string>;
  private readonly acceptedEvents = new Map<string, AcceptedSimulationEvent>();
  private readonly eventSequenceByKey = new Map<string, number>();
  private readonly latestChangeSequenceByFact = new Map<string, number>();
  private readonly usedSimulationMessageIds = new Set<number>();
  private nextEventSequence = 0;

  constructor(
    config: ObjectiveConfig,
    initialOutcomes: Record<string, unknown> | null,
    initialSchemaVersion: number = OBJECTIVE_STATE_SCHEMA_VERSION,
  ) {
    this.factKeys = new Set(Object.keys(config.simulationFacts ?? {}));

    for (const rule of config.objectiveRules ?? []) {
      const key = rule.objectiveKey ?? rule.key;
      if (typeof key !== 'string' || key.length === 0) continue;
      if (this.entries.has(key)) continue;
      const verifiedFactKeys = stringList(rule.verifiedFactKeys);
      this.entries.set(key, {
        key,
        status: 'pending',
        required: rule.required === true,
        closing: rule.closing === true,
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
        const factKeys = stringList(outcome.factKeys);
        const invalidatesFactKeys = stringList(outcome.invalidatesFactKeys);
        outcomes.set(outcome.key, {
          factKeys,
          invalidatesFactKeys: invalidatesFactKeys.filter((factKey) =>
            factKeys.includes(factKey),
          ),
          requiresEventKeys: stringList(outcome.requiresEventKeys),
          requiresFactKeys: stringList(outcome.requiresFactKeys),
        });
      }
      this.eventDefinitions.set(simEvent.key, {
        requiresEventKeys: stringList(simEvent.requiresEventKeys),
        requiresFactKeys: stringList(simEvent.requiresFactKeys),
        outcomes,
      });
    }

    this.loadInitialOutcomes(initialOutcomes, initialSchemaVersion);
  }

  private eventOutcome(
    ref: ObjectiveEvidenceRef,
  ): EventOutcomeFacts | undefined {
    return this.eventDefinitions
      .get(ref.eventKey)
      ?.outcomes.get(ref.outcomeKey);
  }

  private eventOutcomeFacts(ref: ObjectiveEvidenceRef): string[] {
    return this.eventOutcome(ref)?.factKeys ?? [];
  }

  private recordAcceptedEvent(
    ref: ObjectiveEvidenceRef,
    providerMessageId?: number,
  ): number | null {
    const key = objectiveStateStorageKey(ref);
    if (this.acceptedEvents.has(key)) return null;
    const sequence = (this.nextEventSequence += 1);
    this.acceptedEvents.set(key, {
      ref,
      ...(providerMessageId !== undefined ? { providerMessageId } : {}),
      sequence,
    });
    this.eventSequenceByKey.set(key, sequence);
    const outcome = this.eventOutcome(ref);
    for (const factKey of outcome?.invalidatesFactKeys ?? []) {
      this.latestChangeSequenceByFact.set(factKey, sequence);
    }
    return sequence;
  }

  private loadInitialOutcomes(
    initialOutcomes: unknown,
    schemaVersion: number,
  ): void {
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
      // v1/v2 events were provider self-attested. Preserve displayed status
      // history but never upgrade those events into authoritative evidence.
      if (schemaVersion >= OBJECTIVE_STATE_SCHEMA_VERSION) {
        for (const ref of parseStoredRefs(record.events)) {
          if (this.validateSimulationEvent(ref.eventKey, ref.outcomeKey)) {
            this.recordAcceptedEvent(ref);
          }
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
      eventDefinitions: new Map(
        [...this.eventDefinitions.entries()].map(([key, definition]) => [
          key,
          {
            requiresEventKeys: [...definition.requiresEventKeys],
            requiresFactKeys: [...definition.requiresFactKeys],
            outcomes: new Map(
              [...definition.outcomes.entries()].map(
                ([outcomeKey, outcome]) => [
                  outcomeKey,
                  {
                    factKeys: [...outcome.factKeys],
                    invalidatesFactKeys: [...outcome.invalidatesFactKeys],
                    requiresEventKeys: [...outcome.requiresEventKeys],
                    requiresFactKeys: [...outcome.requiresFactKeys],
                  },
                ],
              ),
            ),
          },
        ]),
      ),
      factKeys: new Set(this.factKeys),
      acceptedEvents: new Map(
        [...this.acceptedEvents.entries()].map(([key, accepted]) => [
          key,
          {
            ref: { ...accepted.ref },
            sequence: accepted.sequence,
            ...(accepted.providerMessageId !== undefined
              ? { providerMessageId: accepted.providerMessageId }
              : {}),
          },
        ]),
      ),
      eventSequenceByKey: new Map(this.eventSequenceByKey),
      latestChangeSequenceByFact: new Map(this.latestChangeSequenceByFact),
      usedSimulationMessageIds: new Set(this.usedSimulationMessageIds),
      nextEventSequence: this.nextEventSequence,
    });
    return copy;
  }

  applyObjectiveSignal(
    signal: ObjectiveSignal,
    context?: ObjectiveSignalContext,
  ): ObjectiveEvaluationResult {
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
        const accepted = this.acceptedEvents.get(objectiveStateStorageKey(ref));
        if (!accepted) {
          return this.snapshot(false, false);
        }
        // A provider message cannot cite evidence recorded in the same message
        // (or a later out-of-order message). Persisted evidence has no message id.
        if (
          context?.providerMessageId !== undefined &&
          accepted.providerMessageId !== undefined &&
          accepted.providerMessageId >= context.providerMessageId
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
    } else if (evidence.length > 0) {
      for (const ref of evidence) {
        if (!this.acceptedEvents.has(objectiveStateStorageKey(ref))) {
          return this.snapshot(false, false);
        }
      }
    }

    entry.status = 'met';
    const statusChanged = this.statusesDiffer(beforeStatuses);
    return this.snapshot(true, statusChanged, statusChanged);
  }

  private hasAcceptedEvent(eventKey: string): boolean {
    for (const accepted of this.acceptedEvents.values()) {
      if (accepted.ref.eventKey === eventKey) return true;
    }
    return false;
  }

  private factCoveringSequences(factKey: string): number[] {
    const sequences: number[] = [];
    for (const accepted of this.acceptedEvents.values()) {
      if (this.eventOutcomeFacts(accepted.ref).includes(factKey)) {
        sequences.push(accepted.sequence);
      }
    }
    return sequences;
  }

  private factCurrentlyEstablished(factKey: string): boolean {
    const sequences = this.factCoveringSequences(factKey);
    if (sequences.length === 0) return false;
    const latestChange = this.latestChangeSequenceByFact.get(factKey);
    return (
      latestChange === undefined ||
      sequences.some((sequence) => sequence > latestChange)
    );
  }

  private prerequisitesSatisfied(
    eventKey: string,
    outcome: EventOutcomeFacts,
  ): boolean {
    const definition = this.eventDefinitions.get(eventKey);
    if (!definition) return false;
    const requiredEventKeys = [
      ...definition.requiresEventKeys,
      ...outcome.requiresEventKeys,
    ];
    const requiredFactKeys = [
      ...definition.requiresFactKeys,
      ...outcome.requiresFactKeys,
    ];
    return (
      requiredEventKeys.every((requiredKey) =>
        this.hasAcceptedEvent(requiredKey),
      ) &&
      requiredFactKeys.every((factKey) =>
        this.factCurrentlyEstablished(factKey),
      )
    );
  }

  /**
   * Applies a provider-requested simulation operation only when the server can
   * bind it to sealed configuration, current prerequisites and observed learner
   * interaction. Accepted evidence is recorded as one server occurrence.
   */
  recordSimulationEvent(
    eventKey: string,
    outcomeKey: string,
    context: SimulationOperationContext,
  ): ObjectiveEvaluationResult {
    if (!this.validateSimulationEvent(eventKey, outcomeKey)) {
      return this.snapshot(false, false);
    }
    const ref = { eventKey, outcomeKey };
    const storageKey = objectiveStateStorageKey(ref);
    if (this.acceptedEvents.has(storageKey)) {
      return this.snapshot(true, false, false);
    }
    if (!context?.observedLearnerInteraction) {
      return this.snapshot(false, false);
    }
    const messageId = context.providerMessageId;
    if (
      messageId !== undefined &&
      this.usedSimulationMessageIds.has(messageId)
    ) {
      return this.snapshot(false, false);
    }
    const outcome = this.eventOutcome(ref);
    if (!outcome || !this.prerequisitesSatisfied(eventKey, outcome)) {
      return this.snapshot(false, false);
    }

    const beforeStatuses = this.statusMap();
    this.recordAcceptedEvent(ref, messageId);
    if (messageId !== undefined) this.usedSimulationMessageIds.add(messageId);
    const invalidatedKeys: string[] = [];
    for (const other of this.entries.values()) {
      if (other.status !== 'met') continue;
      if (
        outcome.invalidatesFactKeys.length > 0 &&
        other.verifiedFactKeys.some((factKey) =>
          outcome.invalidatesFactKeys.includes(factKey),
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
    const definition = this.eventDefinitions.get(eventKey);
    if (!definition) return false;
    const outcome = definition.outcomes.get(outcomeKey);
    if (!outcome) return false;
    const prerequisiteEventKeys = [
      ...definition.requiresEventKeys,
      ...outcome.requiresEventKeys,
    ];
    const prerequisiteFactKeys = [
      ...definition.requiresFactKeys,
      ...outcome.requiresFactKeys,
    ];
    return (
      outcome.factKeys.every((factKey) => this.factKeys.has(factKey)) &&
      outcome.invalidatesFactKeys.every((factKey) =>
        outcome.factKeys.includes(factKey),
      ) &&
      prerequisiteEventKeys.every(
        (requiredKey) =>
          requiredKey !== eventKey && this.eventDefinitions.has(requiredKey),
      ) &&
      prerequisiteFactKeys.every((factKey) => this.factKeys.has(factKey))
    );
  }

  private entryHasAuthoritativeCoverage(
    entry: InternalObjectiveEntry,
  ): boolean {
    if (entry.status !== 'met') return false;
    if (entry.verifiedFactKeys.length === 0) return true;
    for (const factKey of entry.verifiedFactKeys) {
      if (!this.factCurrentlyEstablished(factKey)) return false;
    }
    return true;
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
    let closingMet = true;

    for (const entry of this.entries.values()) {
      objectives.push({ key: entry.key, status: entry.status });
      const authoritativelyMet = this.entryHasAuthoritativeCoverage(entry);
      if (entry.closing) closingMet = authoritativelyMet;
      if (entry.required) {
        hasRequired = true;
        if (!authoritativelyMet) {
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
      closingMet,
      persistedOutcomes: {
        objectives,
        events: [...this.acceptedEvents.values()].map((entry) => ({
          ...entry.ref,
        })),
      },
      invalidatedKeys,
    };
  }
}
