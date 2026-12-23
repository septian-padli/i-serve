import { describe, expect, test } from 'bun:test';
import { z } from 'zod';
import {
  CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG,
  CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
  DRAFT_CONTEXTUAL_RULE_REGISTRY,
  contextualActivationIssues,
  contextualInsufficientCategoryFailure,
  deriveVerifiedConversationFacts,
  isContextualEligibilityEnabled,
  isRuleSatisfied,
  parseContextualRuleSet,
  registerDraftContextualRuleSet,
  sealedEvidenceConfigFromConversationConfig,
  unregisterDraftContextualRuleSet,
  validateContextualRuleSet,
  type ContextualRuleSet,
  type SealedScenarioEvidenceConfig,
} from '../../src/features/learning-content/contextual-eligibility';
import { OBJECTIVE_STATE_SCHEMA_VERSION } from '../../src/features/conversation/objective-evaluator';

const sealedConfig = {
  simulationFacts: {
    guest_identity: { key: 'guest_identity', value: 'Sarah Johnson' },
    kitchen_chicken_verification: {
      key: 'kitchen_chicken_verification',
      value: 'confirmed',
    },
    salad_dressing: { key: 'salad_dressing', value: 'dairy-free' },
    vegetable_preparation: { key: 'vegetable_preparation', value: 'no butter' },
  },
  simulationEvents: [
    {
      key: 'kitchen-verification-chicken',
      outcomes: [
        {
          key: 'chicken-preparation-confirmed',
          factKeys: ['kitchen_chicken_verification'],
        },
        {
          key: 'soup-and-dressing-verified',
          factKeys: ['salad_dressing'],
        },
      ],
    },
    {
      key: 'kitchen-verification-vegetables',
      outcomes: [
        {
          key: 'vegetables-without-butter-confirmed',
          factKeys: ['vegetable_preparation'],
          invalidatesFactKeys: ['vegetable_preparation'],
        },
      ],
    },
    {
      key: 'final-order-recap',
      outcomes: [
        {
          key: 'recap-confirmed',
          factKeys: [
            'kitchen_chicken_verification',
            'vegetable_preparation',
            'salad_dressing',
          ],
        },
      ],
    },
  ],
  objectiveRules: [
    {
      objectiveKey: 'verify-and-recap',
      verifiedFactKeys: [
        'kitchen_chicken_verification',
        'vegetable_preparation',
        'salad_dressing',
      ],
    },
  ],
};

const evidenceConfig: SealedScenarioEvidenceConfig =
  sealedEvidenceConfigFromConversationConfig(sealedConfig)!;

const validRuleSet: ContextualRuleSet = {
  schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
  rules: [
    {
      schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
      sourceKey: 'U2-C1-13',
      scenarioSlug: 'taking-order',
      requires: [
        { kind: 'verified_fact', factKey: 'kitchen_chicken_verification' },
      ],
    },
  ],
};

describe('P12 contextual eligibility rule validation (P12-A01, P12-A16)', () => {
  test('accepts a valid versioned rule set against the sealed config', () => {
    expect(validateContextualRuleSet(validRuleSet, evidenceConfig)).toEqual([]);
    expect(parseContextualRuleSet(validRuleSet, evidenceConfig)).toEqual(
      validRuleSet,
    );
  });

  test('rejects unknown schema version and malformed objects', () => {
    expect(
      validateContextualRuleSet(
        { ...validRuleSet, schemaVersion: 999 },
        evidenceConfig,
      ).map((issue) => issue.code),
    ).toContain('UNSUPPORTED_SCHEMA_VERSION');
    expect(
      validateContextualRuleSet({ rules: 'not-an-array' }).map(
        (issue) => issue.code,
      ),
    ).toContain('INVALID_RULE_CONFIGURATION');
    expect(
      validateContextualRuleSet(
        { ...validRuleSet, extra: true },
        evidenceConfig,
      ).length,
    ).toBeGreaterThan(0);
  });

  test('rejects unknown requirement kinds and empty keys', () => {
    const unknownKind = {
      ...validRuleSet,
      rules: [
        {
          ...validRuleSet.rules[0],
          requires: [{ kind: 'transcript_contains', text: 'chicken' }],
        },
      ],
    };
    expect(
      validateContextualRuleSet(unknownKind, evidenceConfig).map(
        (issue) => issue.code,
      ),
    ).toContain('UNKNOWN_REQUIREMENT_KIND');
    const emptyKey = {
      ...validRuleSet,
      rules: [
        {
          ...validRuleSet.rules[0],
          requires: [{ kind: 'verified_fact', factKey: '' }],
        },
      ],
    };
    expect(
      validateContextualRuleSet(emptyKey, evidenceConfig).map(
        (issue) => issue.code,
      ),
    ).toContain('EMPTY_REQUIREMENT_KEY');
  });

  test('rejects duplicate rule sourceKeys and duplicate requirements', () => {
    const duplicateRule = {
      ...validRuleSet,
      rules: [validRuleSet.rules[0], validRuleSet.rules[0]],
    };
    expect(
      validateContextualRuleSet(duplicateRule, evidenceConfig).map(
        (issue) => issue.code,
      ),
    ).toContain('DUPLICATE_REQUIREMENT');
    const duplicateRequirement = {
      ...validRuleSet,
      rules: [
        {
          ...validRuleSet.rules[0],
          requires: [
            { kind: 'verified_fact', factKey: 'kitchen_chicken_verification' },
            { kind: 'verified_fact', factKey: 'kitchen_chicken_verification' },
          ],
        },
      ],
    };
    expect(
      validateContextualRuleSet(duplicateRequirement, evidenceConfig).map(
        (issue) => issue.code,
      ),
    ).toContain('DUPLICATE_REQUIREMENT');
  });

  test('rejects contradictory requirements', () => {
    const contradictory = {
      ...validRuleSet,
      rules: [
        {
          ...validRuleSet.rules[0],
          negatesFactKeys: ['kitchen_chicken_verification'],
        },
      ],
    };
    expect(
      validateContextualRuleSet(contradictory, evidenceConfig).map(
        (issue) => issue.code,
      ),
    ).toContain('CONTRADICTORY_REQUIREMENT');
  });

  test('rejects fact, event and objective keys unknown to the sealed config', () => {
    const unknownFact = {
      ...validRuleSet,
      rules: [
        {
          ...validRuleSet.rules[0],
          requires: [{ kind: 'verified_fact', factKey: 'never_verified_fact' }],
        },
      ],
    };
    expect(
      validateContextualRuleSet(unknownFact, evidenceConfig).map(
        (issue) => issue.code,
      ),
    ).toContain('UNKNOWN_FACT_KEY');
    const unknownEvent = {
      ...validRuleSet,
      rules: [
        {
          ...validRuleSet.rules[0],
          requires: [{ kind: 'verified_event', eventKey: 'missing-event' }],
        },
      ],
    };
    expect(
      validateContextualRuleSet(unknownEvent, evidenceConfig).map(
        (issue) => issue.code,
      ),
    ).toContain('UNKNOWN_EVENT_KEY');
    const unknownObjective = {
      ...validRuleSet,
      rules: [
        {
          ...validRuleSet.rules[0],
          requires: [
            { kind: 'verified_objective', objectiveKey: 'missing-objective' },
          ],
        },
      ],
    };
    expect(
      validateContextualRuleSet(unknownObjective, evidenceConfig).map(
        (issue) => issue.code,
      ),
    ).toContain('UNKNOWN_OBJECTIVE_KEY');
  });

  test('localized actionable failures expose bilingual messages and canonical code', () => {
    const failure = contextualActivationIssues([
      {
        code: 'UNKNOWN_FACT_KEY',
        path: '/rules/0/requires/0/factKey',
        message: 'Unknown',
      },
    ]).failure;
    expect(failure.status).toBe(409);
    expect(failure.code).toBe('READINESS_FAILED');
    expect(failure.issues?.[0].message).toContain('tidak dikenal');
    expect(
      contextualInsufficientCategoryFailure('true_false', 2, 1).failure
        .issues?.[0].code,
    ).toBe('CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES');
  });
});

describe('P12 verified conversation evidence derivation (P12-A02..A09)', () => {
  test('derives only facts proven by accepted events in durable order', () => {
    const facts = deriveVerifiedConversationFacts(evidenceConfig, {
      events: [
        {
          eventKey: 'kitchen-verification-chicken',
          outcomeKey: 'chicken-preparation-confirmed',
        },
        {
          eventKey: 'kitchen-verification-chicken',
          outcomeKey: 'soup-and-dressing-verified',
        },
      ],
      objectives: new Map([['verify-and-recap', 'met']]),
      objectiveSchemaVersion: OBJECTIVE_STATE_SCHEMA_VERSION,
    });
    expect([...facts.verifiedFactKeys].sort()).toEqual([
      'kitchen_chicken_verification',
      'salad_dressing',
    ]);
    expect(facts.authoritativeObjectiveKeys.size).toBe(0);
    expect(isRuleSatisfied(validRuleSet.rules[0], facts)).toBe(true);
  });

  test('respects invalidations until a later confirming event', () => {
    const stale = deriveVerifiedConversationFacts(evidenceConfig, {
      events: [
        {
          eventKey: 'kitchen-verification-vegetables',
          outcomeKey: 'vegetables-without-butter-confirmed',
        },
      ],
      objectives: new Map(),
      objectiveSchemaVersion: OBJECTIVE_STATE_SCHEMA_VERSION,
    });
    expect(stale.verifiedFactKeys.has('vegetable_preparation')).toBe(false);
    const reconfirmed = deriveVerifiedConversationFacts(evidenceConfig, {
      events: [
        {
          eventKey: 'kitchen-verification-vegetables',
          outcomeKey: 'vegetables-without-butter-confirmed',
        },
        { eventKey: 'final-order-recap', outcomeKey: 'recap-confirmed' },
      ],
      objectives: new Map([['verify-and-recap', 'met']]),
      objectiveSchemaVersion: OBJECTIVE_STATE_SCHEMA_VERSION,
    });
    expect(reconfirmed.verifiedFactKeys.has('vegetable_preparation')).toBe(
      true,
    );
    expect(reconfirmed.authoritativeObjectiveKeys.has('verify-and-recap')).toBe(
      true,
    );
  });

  test('never treats pending, unknown, malformed or wrong-version objectives as met', () => {
    const events = [
      {
        eventKey: 'kitchen-verification-chicken',
        outcomeKey: 'chicken-preparation-confirmed',
      },
      {
        eventKey: 'kitchen-verification-chicken',
        outcomeKey: 'soup-and-dressing-verified',
      },
      {
        eventKey: 'kitchen-verification-vegetables',
        outcomeKey: 'vegetables-without-butter-confirmed',
      },
      { eventKey: 'final-order-recap', outcomeKey: 'recap-confirmed' },
    ];
    const pending = deriveVerifiedConversationFacts(evidenceConfig, {
      events,
      objectives: new Map([['verify-and-recap', 'pending']]),
      objectiveSchemaVersion: OBJECTIVE_STATE_SCHEMA_VERSION,
    });
    expect(pending.authoritativeObjectiveKeys.size).toBe(0);
    const wrongVersion = deriveVerifiedConversationFacts(evidenceConfig, {
      events,
      objectives: new Map([['verify-and-recap', 'met']]),
      objectiveSchemaVersion: 2,
    });
    expect(wrongVersion.authoritativeObjectiveKeys.size).toBe(0);
    const unknownRefs = deriveVerifiedConversationFacts(evidenceConfig, {
      events: [
        ...events,
        { eventKey: 'fabricated-event', outcomeKey: 'fabricated-outcome' },
      ],
      objectives: new Map([['verify-and-recap', 'met']]),
      objectiveSchemaVersion: OBJECTIVE_STATE_SCHEMA_VERSION,
    });
    expect(unknownRefs.acceptedEvents.has('fabricated-event')).toBe(false);
  });

  test('supports alternative legitimate outcomes without inventing missing ones', () => {
    const rule: ContextualRuleSet['rules'][number] = {
      schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
      sourceKey: 'U2-C1-08',
      scenarioSlug: 'taking-order',
      requires: [
        {
          kind: 'verified_event',
          eventKey: 'kitchen-verification-chicken',
          outcomeKeys: [
            'chicken-preparation-confirmed',
            'soup-and-dressing-verified',
          ],
        },
      ],
    };
    const alt = deriveVerifiedConversationFacts(evidenceConfig, {
      events: [
        {
          eventKey: 'kitchen-verification-chicken',
          outcomeKey: 'soup-and-dressing-verified',
        },
      ],
      objectives: new Map(),
      objectiveSchemaVersion: OBJECTIVE_STATE_SCHEMA_VERSION,
    });
    expect(isRuleSatisfied(rule, alt)).toBe(true);
    const missing = deriveVerifiedConversationFacts(evidenceConfig, {
      events: [],
      objectives: new Map(),
      objectiveSchemaVersion: OBJECTIVE_STATE_SCHEMA_VERSION,
    });
    expect(isRuleSatisfied(rule, missing)).toBe(false);
  });
});

describe('P12 activation flag and server-owned registry (P12-A03, P12-A10)', () => {
  test('default OFF and server-only registration', () => {
    const original = process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG];
    delete process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG];
    expect(isContextualEligibilityEnabled()).toBe(false);
    process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG] = 'true';
    expect(isContextualEligibilityEnabled()).toBe(true);
    if (original === undefined) {
      delete process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG];
    } else {
      process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG] = original;
    }
    expect(DRAFT_CONTEXTUAL_RULE_REGISTRY.size).toBe(0);
    registerDraftContextualRuleSet('config-1', validRuleSet, evidenceConfig);
    expect(DRAFT_CONTEXTUAL_RULE_REGISTRY.has('config-1')).toBe(true);
    expect(() =>
      registerDraftContextualRuleSet(
        'config-bad',
        { ...validRuleSet, schemaVersion: 42 },
        evidenceConfig,
      ),
    ).toThrow();
    unregisterDraftContextualRuleSet('config-1');
    unregisterDraftContextualRuleSet('config-bad');
    expect(DRAFT_CONTEXTUAL_RULE_REGISTRY.size).toBe(0);
  });

  test('strict schema validation rejects client-shaped eligibility payloads', () => {
    const clientPayload = {
      schemaVersion: 1,
      rules: [],
      verifiedFactKeys: ['kitchen_chicken_verification'],
    };
    expect(
      z.object({ schemaVersion: z.literal(1) }).safeParse(clientPayload)
        .success,
    ).toBe(true);
    expect(validateContextualRuleSet(clientPayload).length).toBeGreaterThan(0);
  });
});

describe('P12 selection-filter integration (P12-A09, P12-A10, P12-A11)', () => {
  test('withholds questions with never-verified facts under enabled contextual policy', async () => {
    const db = {
      select: () => {
        const chain = {
          from: () => chain,
          innerJoin: () => chain,
          where: () => chain,
          limit: async () => [
            {
              objectiveOutcomes: { events: [], objectives: [] },
              objectiveSchemaVersion: OBJECTIVE_STATE_SCHEMA_VERSION,
              simulationFacts: {
                kitchen_chicken_verification: {
                  key: 'kitchen_chicken_verification',
                  value: 'confirmed',
                },
              },
              simulationEvents: [
                {
                  key: 'kitchen-verification-chicken',
                  outcomes: [
                    {
                      key: 'chicken-preparation-confirmed',
                      factKeys: ['kitchen_chicken_verification'],
                    },
                  ],
                },
              ],
              objectiveRules: [
                {
                  objectiveKey: 'verify-and-recap',
                  verifiedFactKeys: ['kitchen_chicken_verification'],
                },
              ],
            },
          ],
        };
        return chain;
      },
    };
    const flag = CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG;
    const previous = process.env[flag];
    process.env[flag] = 'true';
    registerDraftContextualRuleSet('active-config', {
      schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
      rules: [
        {
          schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
          sourceKey: 'U2-C1-13',
          scenarioSlug: 'taking-order',
          requires: [
            { kind: 'verified_fact', factKey: 'kitchen_chicken_verification' },
          ],
        },
      ],
    });
    try {
      const { filterCandidatesByContextualEligibility } =
        await import('../../src/features/learning-content/contextual-eligibility');
      const result = await filterCandidatesByContextualEligibility(
        db as never,
        {
          pool: [{ sourceKey: 'U2-C1-13' }, { sourceKey: 'U2-C1-14' }] as never,
          prerequisiteConversationSessionId: 'conv-1',
          configurationVersionId: 'active-config',
          scenarioSlug: 'taking-order',
        },
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.status).toBe('active');
        expect(
          result.pool.map((row) => (row as { sourceKey?: string }).sourceKey),
        ).toEqual(['U2-C1-14']);
      }
    } finally {
      unregisterDraftContextualRuleSet('active-config');
      if (previous === undefined) delete process.env[flag];
      else process.env[flag] = previous;
    }
  });

  test('disabled flag preserves static bank unchanged', async () => {
    const flag = CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG;
    const previous = process.env[flag];
    delete process.env[flag];
    try {
      const { filterCandidatesByContextualEligibility } =
        await import('../../src/features/learning-content/contextual-eligibility');
      const pool = [{ sourceKey: 'U2-C1-13' }] as never[];
      const result = await filterCandidatesByContextualEligibility(
        {
          select: () => {
            throw new Error('DB must not be queried when disabled');
          },
        } as never,
        {
          pool,
          prerequisiteConversationSessionId: 'conv-1',
          configurationVersionId: 'active-config',
          scenarioSlug: 'taking-order',
        },
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.status).toBe('disabled');
        expect(result.pool).toEqual(pool);
      }
    } finally {
      if (previous === undefined) delete process.env[flag];
      else process.env[flag] = previous;
    }
  });
});
