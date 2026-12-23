import { z } from 'zod';
import { eq } from '../../infrastructure/database/client';
import type { DatabaseClient } from '../../infrastructure/database/client';
import {
  conversationConfigurations,
  conversationSessions,
  practiceSessions,
} from '../../infrastructure/database/schema';
import { OBJECTIVE_STATE_SCHEMA_VERSION } from '../conversation/objective-evaluator';
import type { DomainFailure } from '../conversation/policy-gate';
import type { QuestionPoolRow } from './question-eligibility';

/**
 * DRAFT / SIMULATION-ONLY contextual eligibility model.
 * No academic mapping here is approved; activation requires an explicit server
 * flag and synthetic-scope content.
 */
export const CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION = 1;
export const CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG =
  'ISERVE_CONTEXTUAL_ELIGIBILITY_DRAFT';

export const CONTEXTUAL_ELIGIBILITY_ISSUE_CODES = [
  'UNSUPPORTED_SCHEMA_VERSION',
  'UNKNOWN_REQUIREMENT_KIND',
  'EMPTY_REQUIREMENT_KEY',
  'DUPLICATE_REQUIREMENT',
  'CONTRADICTORY_REQUIREMENT',
  'UNKNOWN_FACT_KEY',
  'UNKNOWN_EVENT_KEY',
  'UNKNOWN_OBJECTIVE_KEY',
  'INVALID_RULE_CONFIGURATION',
] as const;

export type ContextualEligibilityIssueCode =
  (typeof CONTEXTUAL_ELIGIBILITY_ISSUE_CODES)[number];

export interface ContextualEligibilityIssue {
  code: ContextualEligibilityIssueCode;
  path: string;
  message: string;
}

const contextualRequirementSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('verified_fact'),
      factKey: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('verified_event'),
      eventKey: z.string().min(1),
      outcomeKeys: z.array(z.string().min(1)).min(1).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('verified_objective'),
      objectiveKey: z.string().min(1),
    })
    .strict(),
]);

/** Stable academic source keys and logical scenario slug bind each rule. */
const contextualRuleSchema = z
  .object({
    schemaVersion: z.number().int(),
    sourceKey: z.string().min(1),
    scenarioSlug: z.string().min(1),
    requires: z.array(contextualRequirementSchema).min(1),
    negatesFactKeys: z.array(z.string().min(1)).optional(),
  })
  .strict();

const contextualRuleSetSchema = z
  .object({
    schemaVersion: z.number().int(),
    rules: z.array(contextualRuleSchema),
  })
  .strict();

export type ContextualRequirement = z.infer<typeof contextualRequirementSchema>;
export type ContextualEligibilityRule = z.infer<typeof contextualRuleSchema>;
export type ContextualRuleSet = z.infer<typeof contextualRuleSetSchema>;

export interface SealedScenarioEvidenceConfig {
  factKeys: ReadonlySet<string>;
  events: ReadonlyMap<
    string,
    ReadonlyMap<
      string,
      {
        factKeys: readonly string[];
        invalidatesFactKeys: readonly string[];
        requiresEventKeys: readonly string[];
        requiresFactKeys: readonly string[];
      }
    >
  >;
  objectiveCoverage: ReadonlyMap<
    string,
    { verifiedFactKeys: readonly string[] }
  >;
}

export interface ConversationEvidence {
  /** Persisted event refs in durable acceptance order; never client supplied. */
  events: ReadonlyArray<{ eventKey: string; outcomeKey: string }>;
  /** Persisted objective statuses; `met` alone is accepted, and only with coverage. */
  objectives: ReadonlyMap<string, string>;
  /** Objective schema version of the qualifying conversation session. */
  objectiveSchemaVersion: number;
}

export interface VerifiedConversationFacts {
  verifiedFactKeys: ReadonlySet<string>;
  acceptedEvents: ReadonlySet<string>;
  authoritativeObjectiveKeys: ReadonlySet<string>;
}

type DbReader = Pick<DatabaseClient['db'], 'select'>;

/** Server-side activation guard; default OFF. */
export function isContextualEligibilityEnabled(): boolean {
  return process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG] === 'true';
}

function semanticRuleIssues(
  rule: ContextualEligibilityRule,
  rulePath: string,
  config?: SealedScenarioEvidenceConfig,
): ContextualEligibilityIssue[] {
  const issues: ContextualEligibilityIssue[] = [];
  const seen = new Set<string>();
  const requiredFacts = new Set<string>();

  rule.requires.forEach((requirement, index) => {
    const reqPath = `${rulePath}.requires[${index}]`;
    if (requirement.kind === 'verified_fact') {
      requiredFacts.add(requirement.factKey);
      if (config && !config.factKeys.has(requirement.factKey)) {
        issues.push({
          code: 'UNKNOWN_FACT_KEY',
          path: `${reqPath}.factKey`,
          message: `Unknown sealed factKey ${requirement.factKey}`,
        });
      }
    } else if (requirement.kind === 'verified_event') {
      const outcomes = config?.events.get(requirement.eventKey);
      if (config && !outcomes) {
        issues.push({
          code: 'UNKNOWN_EVENT_KEY',
          path: `${reqPath}.eventKey`,
          message: `Unknown sealed eventKey ${requirement.eventKey}`,
        });
      }
      for (const outcomeKey of requirement.outcomeKeys ?? []) {
        if (config && !outcomes?.has(outcomeKey)) {
          issues.push({
            code: 'UNKNOWN_EVENT_KEY',
            path: `${reqPath}.outcomeKeys`,
            message: `Unknown sealed outcomeKey ${outcomeKey} for event ${requirement.eventKey}`,
          });
        }
      }
    } else if (
      config &&
      !config.objectiveCoverage.has(requirement.objectiveKey)
    ) {
      issues.push({
        code: 'UNKNOWN_OBJECTIVE_KEY',
        path: `${reqPath}.objectiveKey`,
        message: `Unknown sealed objectiveKey ${requirement.objectiveKey}`,
      });
    }
    const identity = JSON.stringify(requirement);
    if (seen.has(identity)) {
      issues.push({
        code: 'DUPLICATE_REQUIREMENT',
        path: reqPath,
        message: `Duplicate contextual requirement ${identity}`,
      });
    }
    seen.add(identity);
  });

  for (const factKey of rule.negatesFactKeys ?? []) {
    if (requiredFacts.has(factKey)) {
      issues.push({
        code: 'CONTRADICTORY_REQUIREMENT',
        path: `${rulePath}.negatesFactKeys`,
        message: `Fact ${factKey} cannot be both required and negated`,
      });
    }
    if (config && !config.factKeys.has(factKey)) {
      issues.push({
        code: 'UNKNOWN_FACT_KEY',
        path: `${rulePath}.negatesFactKeys`,
        message: `Unknown sealed factKey ${factKey}`,
      });
    }
  }
  return issues;
}

const looseRuleSetSchema = z
  .object({
    schemaVersion: z.unknown(),
    rules: z.unknown(),
  })
  .strict();
const looseRuleSchema = z
  .object({
    schemaVersion: z.unknown(),
    sourceKey: z.string(),
    scenarioSlug: z.string(),
    requires: z.array(z.unknown()),
    negatesFactKeys: z.array(z.string()).optional(),
  })
  .strict();

/** Validates an untrusted rule set against the sealed conversation config. */
export function validateContextualRuleSet(
  input: unknown,
  config?: SealedScenarioEvidenceConfig,
): ContextualEligibilityIssue[] {
  if (!isObject(input)) {
    return [
      {
        code: 'INVALID_RULE_CONFIGURATION',
        path: '/',
        message: 'Rule set must be an object',
      },
    ];
  }
  const loose = looseRuleSetSchema.safeParse(input);
  if (!loose.success) {
    const issue = loose.error.issues[0];
    return [
      {
        code: 'INVALID_RULE_CONFIGURATION',
        path: `/${issue.path.join('/')}`,
        message: issue.message,
      },
    ];
  }
  if (loose.data.schemaVersion !== CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION) {
    return [
      {
        code: 'UNSUPPORTED_SCHEMA_VERSION',
        path: '/schemaVersion',
        message: `Unsupported schemaVersion ${String(loose.data.schemaVersion)}`,
      },
    ];
  }
  if (!Array.isArray(loose.data.rules)) {
    return [
      {
        code: 'INVALID_RULE_CONFIGURATION',
        path: '/rules',
        message: 'rules must be an array',
      },
    ];
  }
  const issues: ContextualEligibilityIssue[] = [];
  const seenRules = new Set<string>();
  for (let ruleIndex = 0; ruleIndex < loose.data.rules.length; ruleIndex += 1) {
    const rawRule = loose.data.rules[ruleIndex];
    const rulePath = `/rules/${ruleIndex}`;
    if (!isObject(rawRule)) {
      issues.push({
        code: 'INVALID_RULE_CONFIGURATION',
        path: rulePath,
        message: 'Rule must be an object',
      });
      continue;
    }
    if (rawRule.schemaVersion !== CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION) {
      issues.push({
        code: 'UNSUPPORTED_SCHEMA_VERSION',
        path: `${rulePath}/schemaVersion`,
        message: `Unsupported schemaVersion ${String(rawRule.schemaVersion)}`,
      });
    }
    const parsedRule = contextualRuleSchema.safeParse(rawRule);
    if (!parsedRule.success) {
      const issue = parsedRule.error.issues[0];
      const code: ContextualEligibilityIssueCode = (() => {
        if (issue.code === 'too_small') return 'EMPTY_REQUIREMENT_KEY';
        if (issue.path.includes('kind')) return 'UNKNOWN_REQUIREMENT_KIND';
        if (issue.path.includes('factKey') || issue.path.includes('negatesFactKeys'))
          return 'UNKNOWN_FACT_KEY';
        if (issue.path.includes('eventKey')) return 'UNKNOWN_EVENT_KEY';
        if (issue.path.includes('objectiveKey')) return 'UNKNOWN_OBJECTIVE_KEY';
        if (issue.code === 'invalid_type') return 'INVALID_RULE_CONFIGURATION';
        return 'INVALID_RULE_CONFIGURATION';
      })();
      issues.push({
        code,
        path: `${rulePath}/${issue.path.join('/')}`,
        message: issue.message,
      });
      continue;
    }
    const rule = parsedRule.data;
    if (seenRules.has(rule.sourceKey)) {
      issues.push({
        code: 'DUPLICATE_REQUIREMENT',
        path: `${rulePath}/sourceKey`,
        message: `Duplicate rule for ${rule.sourceKey}`,
      });
    }
    seenRules.add(rule.sourceKey);
    const requires = new Set<string>();
    for (let reqIndex = 0; reqIndex < rule.requires.length; reqIndex += 1) {
      const requirement = rule.requires[reqIndex];
      const reqPath = `${rulePath}/requires/${reqIndex}`;
      if (requirement.kind === 'verified_fact') {
        if (config && !config.factKeys.has(requirement.factKey)) {
          issues.push({
            code: 'UNKNOWN_FACT_KEY',
            path: `${reqPath}/factKey`,
            message: `Unknown factKey ${requirement.factKey}`,
          });
        }
        const key = `fact:${requirement.factKey}`;
        if (requires.has(key)) {
          issues.push({
            code: 'DUPLICATE_REQUIREMENT',
            path: reqPath,
            message: `Duplicate requirement ${key}`,
          });
        }
        requires.add(key);
      } else if (requirement.kind === 'verified_event') {
        if (config && !config.events.has(requirement.eventKey)) {
          issues.push({
            code: 'UNKNOWN_EVENT_KEY',
            path: `${reqPath}/eventKey`,
            message: `Unknown eventKey ${requirement.eventKey}`,
          });
        }
        for (const outcomeKey of requirement.outcomeKeys ?? []) {
          if (config && !config.events.get(requirement.eventKey)?.has(outcomeKey)) {
            issues.push({
              code: 'UNKNOWN_EVENT_KEY',
              path: `${reqPath}/outcomeKeys`,
              message: `Unknown outcomeKey ${outcomeKey}`,
            });
          }
          const key = `event:${requirement.eventKey}:${outcomeKey}`;
          if (requires.has(key)) {
            issues.push({
              code: 'DUPLICATE_REQUIREMENT',
              path: reqPath,
              message: `Duplicate requirement ${key}`,
            });
          }
          requires.add(key);
        }
        if (!requirement.outcomeKeys) {
          const key = `event:${requirement.eventKey}`;
          if (requires.has(key)) {
            issues.push({
              code: 'DUPLICATE_REQUIREMENT',
              path: reqPath,
              message: `Duplicate requirement ${key}`,
            });
          }
          requires.add(key);
        }
      } else {
        if (config && !config.objectiveCoverage.has(requirement.objectiveKey)) {
          issues.push({
            code: 'UNKNOWN_OBJECTIVE_KEY',
            path: `${reqPath}/objectiveKey`,
            message: `Unknown objectiveKey ${requirement.objectiveKey}`,
          });
        }
        const key = `objective:${requirement.objectiveKey}`;
        if (requires.has(key)) {
          issues.push({
            code: 'DUPLICATE_REQUIREMENT',
            path: reqPath,
            message: `Duplicate requirement ${key}`,
          });
        }
        requires.add(key);
      }
    }
    for (const negated of rule.negatesFactKeys ?? []) {
      if (config && !config.factKeys.has(negated)) {
        issues.push({
          code: 'UNKNOWN_FACT_KEY',
          path: `${rulePath}/negatesFactKeys`,
          message: `Unknown factKey ${negated}`,
        });
      }
      if (requires.has(`fact:${negated}`)) {
        issues.push({
          code: 'CONTRADICTORY_REQUIREMENT',
          path: `${rulePath}/negatesFactKeys`,
          message: `Fact ${negated} both required and negated`,
        });
      }
    }
  }
  return issues;
}

/** Parses and strictly validates a rule set; throws on invalid configuration. */
export function parseContextualRuleSet(
  input: unknown,
  config?: SealedScenarioEvidenceConfig,
): ContextualRuleSet {
  const issues = validateContextualRuleSet(input, config);
  if (issues.length > 0) {
    throw new Error(
      `Invalid contextual eligibility configuration: ${issues.map((issue) => `${issue.code}@${issue.path}`).join(', ')}`,
    );
  }
  return input as ContextualRuleSet;
}

export const DRAFT_CONTEXTUAL_RULE_REGISTRY = new Map<
  string,
  ContextualRuleSet
>();

export function registerDraftContextualRuleSet(
  configVersionId: string,
  ruleSet: ContextualRuleSet,
  config?: SealedScenarioEvidenceConfig,
): void {
  const issues = validateContextualRuleSet(ruleSet, config);
  if (issues.length > 0) {
    throw new Error(
      `Invalid contextual eligibility configuration: ${issues.map((issue) => `${issue.code}@${issue.path}`).join(', ')}`,
    );
  }
  DRAFT_CONTEXTUAL_RULE_REGISTRY.set(configVersionId, ruleSet);
}

export function unregisterDraftContextualRuleSet(
  configVersionId: string,
): void {
  DRAFT_CONTEXTUAL_RULE_REGISTRY.delete(configVersionId);
}

const ISSUE_MESSAGES: Record<
  ContextualEligibilityIssueCode,
  { en: string; id: string }
> = {
  UNSUPPORTED_SCHEMA_VERSION: {
    en: 'Unsupported contextual eligibility schema version',
    id: 'Versi skema eligibilitas kontekstual tidak didukung',
  },
  UNKNOWN_REQUIREMENT_KIND: {
    en: 'Unknown contextual eligibility requirement kind',
    id: 'Jenis persyaratan eligibilitas kontekstual tidak dikenal',
  },
  EMPTY_REQUIREMENT_KEY: {
    en: 'Contextual eligibility requirement key must not be empty',
    id: 'Kunci persyaratan eligibilitas kontekstual tidak boleh kosong',
  },
  DUPLICATE_REQUIREMENT: {
    en: 'Duplicate contextual eligibility requirement',
    id: 'Persyaratan eligibilitas kontekstual duplikat',
  },
  CONTRADICTORY_REQUIREMENT: {
    en: 'Contradictory contextual eligibility requirements',
    id: 'Persyaratan eligibilitas kontekstual bertentangan',
  },
  UNKNOWN_FACT_KEY: {
    en: 'Contextual eligibility references an unknown fact key',
    id: 'Eligibilitas kontekstual merujuk kunci fakta yang tidak dikenal',
  },
  UNKNOWN_EVENT_KEY: {
    en: 'Contextual eligibility references an unknown event key',
    id: 'Eligibilitas kontekstual merujuk kunci peristiwa yang tidak dikenal',
  },
  UNKNOWN_OBJECTIVE_KEY: {
    en: 'Contextual eligibility references an unknown objective key',
    id: 'Eligibilitas kontekstual merujuk kunci tujuan yang tidak dikenal',
  },
  INVALID_RULE_CONFIGURATION: {
    en: 'Malformed contextual eligibility configuration',
    id: 'Konfigurasi eligibilitas kontekstual tidak valid',
  },
};

function localizedIssues(
  issues: readonly ContextualEligibilityIssue[],
): Array<{ path: string; code: string; message: string }> {
  return issues.map((issue) => {
    const text =
      ISSUE_MESSAGES[issue.code] ?? ISSUE_MESSAGES.INVALID_RULE_CONFIGURATION;
    return {
      path: issue.path,
      code: `CONTEXTUAL_ELIGIBILITY_${issue.code}`,
      message: `${text.en} / ${text.id} (${issue.path})`,
    };
  });
}

export function contextualActivationIssues(
  issues: readonly ContextualEligibilityIssue[],
): { ok: false; failure: DomainFailure } {
  return {
    ok: false,
    failure: {
      status: 409,
      code: 'READINESS_FAILED',
      detail:
        'Contextual eligibility configuration is invalid / Konfigurasi eligibilitas kontekstual tidak valid',
      issues: localizedIssues(issues),
    },
  };
}

export function contextualInsufficientCategoryFailure(
  questionType: string,
  requiredCount: number,
  availableCount: number,
): { ok: false; failure: DomainFailure } {
  return {
    ok: false,
    failure: {
      status: 409,
      code: 'READINESS_FAILED',
      detail: `Category ${questionType} has ${availableCount} context-eligible question(s); ${requiredCount} required with verified conversation evidence / Kategori ${questionType} memiliki ${availableCount} soal eligibel kontekstual; dibutuhkan ${requiredCount} dengan bukti percakapan terverifikasi`,
      issues: [
        {
          path: 'questions',
          code: 'CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES',
          message: `Category ${questionType} requires ${requiredCount} context-eligible question(s) (found ${availableCount}); complete the qualifying conversation or select an approved static bank / Kategori ${questionType} membutuhkan ${requiredCount} soal eligibel kontekstual (ditemukan ${availableCount}); selesaikan percakapan prasyarat atau pilih bank statis yang disetujui`,
        },
      ],
    },
  };
}

export function sealedEvidenceConfigFromConversationConfig(
  config: unknown,
): SealedScenarioEvidenceConfig | null {
  if (!isObject(config)) return null;
  const factKeys = new Set<string>();
  if (isObject(config.simulationFacts)) {
    for (const key of Object.keys(config.simulationFacts)) {
      if (key.length > 0) factKeys.add(key);
    }
  }
  const events = new Map<
    string,
    Map<
      string,
      {
        factKeys: string[];
        invalidatesFactKeys: string[];
        requiresEventKeys: string[];
        requiresFactKeys: string[];
      }
    >
  >();
  if (Array.isArray(config.simulationEvents)) {
    for (const simEvent of config.simulationEvents) {
      if (
        !isObject(simEvent) ||
        typeof simEvent.key !== 'string' ||
        simEvent.key.length === 0 ||
        !Array.isArray(simEvent.outcomes)
      ) {
        continue;
      }
      const outcomes = new Map<
        string,
        {
          factKeys: string[];
          invalidatesFactKeys: string[];
          requiresEventKeys: string[];
          requiresFactKeys: string[];
        }
      >();
      for (const outcome of simEvent.outcomes) {
        if (
          !isObject(outcome) ||
          typeof outcome.key !== 'string' ||
          outcome.key.length === 0 ||
          !Array.isArray(outcome.factKeys)
        ) {
          continue;
        }
        const factList = outcome.factKeys.filter(
          (key): key is string => typeof key === 'string' && key.length > 0,
        );
        const invalidates = Array.isArray(outcome.invalidatesFactKeys)
          ? outcome.invalidatesFactKeys.filter(
              (key): key is string =>
                typeof key === 'string' && key.length > 0,
            )
          : [];
        outcomes.set(outcome.key, {
          factKeys: factList,
          invalidatesFactKeys: invalidates.filter((key) =>
            factList.includes(key),
          ),
          requiresEventKeys: Array.isArray(outcome.requiresEventKeys)
            ? outcome.requiresEventKeys.filter(
                (key): key is string =>
                  typeof key === 'string' && key.length > 0,
              )
            : [],
          requiresFactKeys: Array.isArray(outcome.requiresFactKeys)
            ? outcome.requiresFactKeys.filter(
                (key): key is string =>
                  typeof key === 'string' && key.length > 0,
              )
            : [],
        });
      }
      events.set(simEvent.key, outcomes);
    }
  }
  const objectiveCoverage = new Map<string, { verifiedFactKeys: string[] }>();
  if (Array.isArray(config.objectiveRules)) {
    for (const rule of config.objectiveRules) {
      if (!isObject(rule)) continue;
      const key =
        typeof rule.objectiveKey === 'string'
          ? rule.objectiveKey
          : typeof rule.key === 'string'
            ? rule.key
            : null;
      if (!key) continue;
      objectiveCoverage.set(key, {
        verifiedFactKeys: Array.isArray(rule.verifiedFactKeys)
          ? rule.verifiedFactKeys.filter(
              (factKey): factKey is string =>
                typeof factKey === 'string' && factKey.length > 0,
            )
          : [],
      });
    }
  }
  return { factKeys, events, objectiveCoverage };
}

function parseConversationEvidence(
  raw: unknown,
  objectiveSchemaVersion: number,
): ConversationEvidence | null {
  if (!isObject(raw)) return null;
  const events: Array<{ eventKey: string; outcomeKey: string }> = [];
  if (raw.events !== undefined) {
    if (!Array.isArray(raw.events)) return null;
    for (const item of raw.events) {
      if (
        !isObject(item) ||
        typeof item.eventKey !== 'string' ||
        item.eventKey.length === 0 ||
        typeof item.outcomeKey !== 'string' ||
        item.outcomeKey.length === 0
      ) {
        return null;
      }
      events.push({ eventKey: item.eventKey, outcomeKey: item.outcomeKey });
    }
  }
  const objectives = new Map<string, string>();
  if (raw.objectives !== undefined) {
    if (!Array.isArray(raw.objectives)) return null;
    for (const item of raw.objectives) {
      if (
        !isObject(item) ||
        typeof item.key !== 'string' ||
        item.key.length === 0 ||
        typeof item.status !== 'string'
      ) {
        return null;
      }
      objectives.set(item.key, item.status);
    }
  }
  return { events, objectives, objectiveSchemaVersion };
}

/**
 * Replays persisted conversation event refs in durable order using the sealed
 * scenario conversation config. Mirrors objective-evaluator rules: accepted
 * events establish outcome factKeys, invalidations suppress stale facts until
 * a strictly later confirming event, and malformed refs or non-met objectives
 * never invent evidence.
 */
export function deriveVerifiedConversationFacts(
  config: SealedScenarioEvidenceConfig,
  evidence: ConversationEvidence,
): VerifiedConversationFacts {
  const verifiedFactKeys = new Set<string>();
  const acceptedEvents = new Set<string>();
  const authoritativeObjectiveKeys = new Set<string>();
  const eventSequenceByKey = new Map<string, number>();
  const latestInvalidationByFact = new Map<string, number>();
  let sequence = 0;

  for (const ref of evidence.events) {
    if (
      typeof ref.eventKey !== 'string' ||
      ref.eventKey.length === 0 ||
      typeof ref.outcomeKey !== 'string' ||
      ref.outcomeKey.length === 0
    ) {
      continue;
    }
    const storageKey = `${ref.eventKey}\u0000${ref.outcomeKey}`;
    if (acceptedEvents.has(storageKey)) continue;
    const outcome = config.events.get(ref.eventKey)?.get(ref.outcomeKey);
    if (!outcome) continue;
    sequence += 1;
    acceptedEvents.add(storageKey);
    acceptedEvents.add(ref.eventKey);
    eventSequenceByKey.set(storageKey, sequence);
    for (const factKey of outcome.invalidatesFactKeys) {
      if (outcome.factKeys.includes(factKey)) {
        latestInvalidationByFact.set(factKey, sequence);
      }
    }
  }

  for (const [storageKey, eventSequence] of eventSequenceByKey) {
    const [eventKey, outcomeKey] = storageKey.split('\u0000');
    const outcome = config.events.get(eventKey)?.get(outcomeKey);
    if (!outcome) continue;
    for (const factKey of outcome.factKeys) {
      if (!config.factKeys.has(factKey)) continue;
      const latestInvalidation = latestInvalidationByFact.get(factKey);
      if (latestInvalidation !== undefined && eventSequence <= latestInvalidation) {
        continue;
      }
      verifiedFactKeys.add(factKey);
    }
  }

  if (evidence.objectiveSchemaVersion !== OBJECTIVE_STATE_SCHEMA_VERSION) {
    return { verifiedFactKeys, acceptedEvents, authoritativeObjectiveKeys };
  }
  for (const [objectiveKey, status] of evidence.objectives) {
    if (status !== 'met') continue;
    const objective = config.objectiveCoverage.get(objectiveKey);
    if (!objective) continue;
    if (
      objective.verifiedFactKeys.some((factKey) => !verifiedFactKeys.has(factKey))
    ) {
      continue;
    }
    authoritativeObjectiveKeys.add(objectiveKey);
  }
  return { verifiedFactKeys, acceptedEvents, authoritativeObjectiveKeys };
}

export function isRuleSatisfied(
  rule: ContextualEligibilityRule,
  facts: VerifiedConversationFacts,
): boolean {
  for (const requirement of rule.requires) {
    if (requirement.kind === 'verified_fact') {
      if (!facts.verifiedFactKeys.has(requirement.factKey)) return false;
    } else if (requirement.kind === 'verified_event') {
      const accepted = requirement.outcomeKeys
        ? requirement.outcomeKeys.some((outcomeKey) =>
            facts.acceptedEvents.has(`${requirement.eventKey}\u0000${outcomeKey}`),
          )
        : facts.acceptedEvents.has(requirement.eventKey);
      if (!accepted) return false;
    } else if (!facts.authoritativeObjectiveKeys.has(requirement.objectiveKey)) {
      return false;
    }
  }
  return (rule.negatesFactKeys ?? []).every(
    (factKey) => !facts.verifiedFactKeys.has(factKey),
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function loadVerifiedFactsForPrerequisite(
  db: Pick<DatabaseClient['db'], 'select'>,
  params: { conversationSessionId: string },
): Promise<VerifiedConversationFacts> {
  const [row] = await db
    .select({
      objectiveOutcomes: conversationSessions.objectiveOutcomes,
      objectiveSchemaVersion: conversationSessions.objectiveSchemaVersion,
      simulationFacts: conversationConfigurations.simulationFacts,
      simulationEvents: conversationConfigurations.simulationEvents,
      objectiveRules: conversationConfigurations.objectiveRules,
    })
    .from(conversationSessions)
    .innerJoin(
      practiceSessions,
      eq(practiceSessions.id, conversationSessions.sessionId),
    )
    .innerJoin(
      conversationConfigurations,
      eq(
        conversationConfigurations.configurationVersionId,
        practiceSessions.activityConfigurationVersionId,
      ),
    )
    .where(eq(conversationSessions.sessionId, params.conversationSessionId))
    .limit(1);
  if (!row) {
    return {
      verifiedFactKeys: new Set(),
      acceptedEvents: new Set(),
      authoritativeObjectiveKeys: new Set(),
    };
  }
  const config = sealedEvidenceConfigFromConversationConfig({
    simulationFacts: row.simulationFacts,
    simulationEvents: row.simulationEvents,
    objectiveRules: row.objectiveRules,
  });
  const evidence = parseConversationEvidence(
    row.objectiveOutcomes,
    row.objectiveSchemaVersion,
  );
  if (!config || !evidence) {
    return {
      verifiedFactKeys: new Set(),
      acceptedEvents: new Set(),
      authoritativeObjectiveKeys: new Set(),
    };
  }
  return deriveVerifiedConversationFacts(config, evidence);
}

export async function filterCandidatesByContextualEligibility(
  db: Pick<DatabaseClient['db'], 'select'>,
  params: {
    pool: QuestionPoolRow[];
    prerequisiteConversationSessionId: string;
    configurationVersionId: string;
    scenarioSlug: string;
  },
): Promise<
  | { ok: true; pool: QuestionPoolRow[]; status: 'disabled' | 'active' }
  | { ok: false; failure: DomainFailure }
> {
  if (!isContextualEligibilityEnabled()) {
    return { ok: true, pool: params.pool, status: 'disabled' };
  }
  const ruleSet = DRAFT_CONTEXTUAL_RULE_REGISTRY.get(
    params.configurationVersionId,
  );
  if (!ruleSet) {
    return { ok: true, pool: params.pool, status: 'disabled' };
  }
  const [row] = await db
    .select({
      objectiveOutcomes: conversationSessions.objectiveOutcomes,
      objectiveSchemaVersion: conversationSessions.objectiveSchemaVersion,
      simulationFacts: conversationConfigurations.simulationFacts,
      simulationEvents: conversationConfigurations.simulationEvents,
      objectiveRules: conversationConfigurations.objectiveRules,
    })
    .from(conversationSessions)
    .innerJoin(
      practiceSessions,
      eq(practiceSessions.id, conversationSessions.sessionId),
    )
    .innerJoin(
      conversationConfigurations,
      eq(
        conversationConfigurations.configurationVersionId,
        practiceSessions.activityConfigurationVersionId,
      ),
    )
    .where(
      eq(
        conversationSessions.sessionId,
        params.prerequisiteConversationSessionId,
      ),
    )
    .limit(1);
  const sealedConfig = row
    ? sealedEvidenceConfigFromConversationConfig({
        simulationFacts: row.simulationFacts,
        simulationEvents: row.simulationEvents,
        objectiveRules: row.objectiveRules,
      })
    : null;
  const issues = validateContextualRuleSet(ruleSet, sealedConfig ?? undefined);
  if (issues.length > 0 || !sealedConfig) {
    return contextualActivationIssues(
      issues.length > 0
        ? issues
        : [
            {
              code: 'INVALID_RULE_CONFIGURATION',
              path: '/conversationConfig',
              message: 'Sealed conversation configuration unavailable',
            },
          ],
    );
  }
  const relevantRules = ruleSet.rules.filter(
    (rule) => rule.scenarioSlug === params.scenarioSlug,
  );
  if (relevantRules.length === 0) {
    return { ok: true, pool: params.pool, status: 'active' };
  }
  const evidence = row
    ? parseConversationEvidence(row.objectiveOutcomes, row.objectiveSchemaVersion)
    : null;
  const verified = evidence
    ? deriveVerifiedConversationFacts(sealedConfig, evidence)
    : {
        verifiedFactKeys: new Set<string>(),
        acceptedEvents: new Set<string>(),
        authoritativeObjectiveKeys: new Set<string>(),
      };
  const rulesBySourceKey = new Map(
    relevantRules.map((rule) => [rule.sourceKey, rule]),
  );
  return {
    ok: true,
    status: 'active',
    pool: params.pool.filter((item) => {
      const rule = item.sourceKey
        ? rulesBySourceKey.get(item.sourceKey)
        : undefined;
      return !rule || isRuleSatisfied(rule, verified);
    }),
  };
}
