import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import {
  CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG,
  CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
  contextualInsufficientCategoryFailure,
  registerDraftContextualRuleSet,
  unregisterDraftContextualRuleSet,
  validateContextualRuleSet,
  type ContextualRuleSet,
} from '../../src/features/learning-content/contextual-eligibility';
import { OBJECTIVE_STATE_SCHEMA_VERSION } from '../../src/features/conversation/objective-evaluator';
import {
  createActivitySession,
  loadActivitySessionDetail,
} from '../../src/features/activity/activity-lifecycle';
import { selectCategorizedQuestionPackage } from '../../src/features/activity/question-selection';
import { QUESTION_CATEGORY_QUORUM } from '../../src/contracts/dto';
import {
  CATEGORY_ORDER,
  loadQuestionPool,
  type QuestionPoolRow,
} from '../../src/features/learning-content/question-eligibility';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from './helpers/sealed-activity-fixture';
import { createConversationSessionFixture } from './helpers/conversation-fixture';
import { createProfile, createSealedAiBundle } from '../database/helpers';

const testUrl = process.env.TEST_DATABASE_URL;
const devUrl = process.env.DATABASE_URL;
if (!testUrl || !devUrl)
  throw new Error('TEST_DATABASE_URL and DATABASE_URL are required');
assertIsolatedTestDatabase(testUrl, devUrl);
const previousFlag = process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG];

let sql: SQL;
let client: DatabaseClient;
let studentId: string;
let lecturerId: string;
let fixture: SealedActivityFixture;
let conversationId: string;

const FLAG = CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG;
const SCHEMA = CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION;
const FACT_CHICKEN = 'kitchen_chicken_verification';
const FACT_VEG = 'vegetable_preparation';
const EVENT_KITCHEN = 'kitchen-verification-chicken';
const OUTCOME_CONFIRMED = 'chicken-preparation-confirmed';
const OUTCOME_INVALIDATE = 'chicken-preparation-invalidated';
const OBJECTIVE_KEY = 'verify-and-recap';

const SEALED_CONVERSATION_CONFIG = {
  simulationFacts: {
    [FACT_CHICKEN]: {
      description: '[SYNTHETIC] chicken verified',
      value: 'confirmed',
    },
    [FACT_VEG]: {
      description: '[SYNTHETIC] vegetables verified',
      value: 'no butter',
    },
  },
  simulationEvents: [
    {
      key: EVENT_KITCHEN,
      trigger: '[SYNTHETIC] verification event',
      outcomes: [
        { key: OUTCOME_CONFIRMED, factKeys: [FACT_CHICKEN] },
        {
          key: OUTCOME_INVALIDATE,
          factKeys: [FACT_CHICKEN],
          invalidatesFactKeys: [FACT_CHICKEN],
        },
      ],
    },
  ],
  objectiveRules: [
    {
      objectiveKey: OBJECTIVE_KEY,
      rule: '[SYNTHETIC] verify',
      required: true,
      verifiedFactKeys: [FACT_CHICKEN],
    },
  ],
};

const CONFIRMED_EVIDENCE = {
  objectives: [{ key: OBJECTIVE_KEY, status: 'met' }],
  events: [{ eventKey: EVENT_KITCHEN, outcomeKey: OUTCOME_CONFIRMED }],
};

const INVALIDATED_EVIDENCE = {
  objectives: [{ key: OBJECTIVE_KEY, status: 'pending' }],
  events: [{ eventKey: EVENT_KITCHEN, outcomeKey: OUTCOME_INVALIDATE }],
};

function questionTypesFor(count: number): string[] {
  const types: string[] = [];
  for (let i = 0; i < count; i += 1) {
    types.push(CATEGORY_ORDER[i % CATEGORY_ORDER.length]!);
  }
  return types;
}

async function createCategorizedFixture(
  questionCount = 12,
  options: { referenceAnswers?: ReadonlyArray<string | null> } = {},
): Promise<SealedActivityFixture> {
  return createPublishedActivityFixture(sql, {
    questionCount,
    showQuestionText: true,
    questionTypes: questionTypesFor(questionCount),
    questionBankMode: 'categorized',
    referenceAnswers: options.referenceAnswers,
    lecturerProfileId: lecturerId,
  });
}

async function seedSealedConversationConfig(
  activityFixture: SealedActivityFixture,
): Promise<string> {
  const [existing] = await sql`
    SELECT v.id
      FROM app.activity_configurations c
      JOIN app.activity_configuration_versions v ON v.configuration_id = c.id
     WHERE c.scenario_id = ${activityFixture.scenarioId}
       AND c.activity_type = 'conversation'
     ORDER BY v.version_no DESC
     LIMIT 1
  `;
  if (existing) {
    await sql`
      DELETE FROM app.conversation_configurations
       WHERE configuration_version_id = ${existing.id}
    `;
    await sql`
      DELETE FROM app.activity_configuration_versions
       WHERE id = ${existing.id}
    `;
    await sql`
      DELETE FROM app.activity_configurations
       WHERE scenario_id = ${activityFixture.scenarioId}
         AND activity_type = 'conversation'
    `;
  }
  const ai = await createSealedAiBundle(sql, 'conversation');
  const [activity] = await sql`
    INSERT INTO app.activity_configurations (scenario_id, activity_type)
    VALUES (${activityFixture.scenarioId}, 'conversation')
    RETURNING id
  `;
  const [version] = await sql`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (${activity.id}, 1, 'conversation', ${ai.aiConfigurationVersionId})
    RETURNING id
  `;
  await sql`
    INSERT INTO app.conversation_configurations
      (configuration_version_id, initiator, guest_profile, student_role,
       simulation_facts, simulation_events, objective_rules)
    VALUES (
      ${version.id}, 'ai',
      ${{ name: '[SYNTHETIC] Guest', privateNote: 'SYNTHETIC_PRIVATE_GUEST_TEXT_DO_NOT_LEAK' }}::jsonb,
      'waiter',
      ${SEALED_CONVERSATION_CONFIG.simulationFacts}::jsonb,
      ${SEALED_CONVERSATION_CONFIG.simulationEvents}::jsonb,
      ${SEALED_CONVERSATION_CONFIG.objectiveRules}::jsonb
    )
  `;
  await sql`UPDATE app.activity_configuration_versions SET sealed_at = now() WHERE id = ${version.id}`;
  await sql`
    UPDATE app.activity_configurations
       SET published_version_id = ${version.id}, enabled = true
     WHERE id = ${activity.id}
  `;
  const created = await createConversationSessionFixture(sql, {
    studentProfileId: studentId,
    unitVersionId: activityFixture.unitVersionId,
    scenarioVersionId: activityFixture.scenarioVersionId,
    scenarioId: activityFixture.scenarioId,
  });
  return created.sessionId;
}

function setObjectiveOutcomes(
  sessionId: string,
  outcome: Record<string, unknown> | null,
  schemaVersion = OBJECTIVE_STATE_SCHEMA_VERSION,
): Promise<unknown> {
  return sql`
    UPDATE app.conversation_sessions
       SET objective_outcomes = ${outcome}::jsonb,
           objective_schema_version = ${schemaVersion}
     WHERE session_id = ${sessionId}
  `;
}

function ruleSetFor(
  activityFixture: SealedActivityFixture,
  sourceKeys: readonly string[],
  requiresOrFactKey: ContextualRuleSet['rules'][number]['requires'] | string = [
    { kind: 'verified_fact', factKey: FACT_CHICKEN },
  ],
): ContextualRuleSet {
  const requires =
    typeof requiresOrFactKey === 'string'
      ? [{ kind: 'verified_fact' as const, factKey: requiresOrFactKey }]
      : requiresOrFactKey;
  return {
    schemaVersion: SCHEMA,
    rules: sourceKeys.map((sourceKey) => ({
      schemaVersion: SCHEMA,
      sourceKey,
      scenarioSlug: activityFixture.scenarioSlug,
      requires,
    })),
  };
}

async function createSessionViaService(
  activityFixture: SealedActivityFixture,
  creationKey: string,
  extraBody: Record<string, unknown> = {},
) {
  return createActivitySession(client.db, {
    studentId,
    creationKey,
    rawBody: {
      unitSlug: activityFixture.unitSlug,
      scenarioSlug: activityFixture.scenarioSlug,
      activityType: 'activity',
      ...extraBody,
    },
  });
}

async function slotQuestionKeys(sessionSlug: string): Promise<string[]> {
  return (
    await sql`
    SELECT q.source_key
      FROM app.activity_session_questions sq
      JOIN app.practice_sessions p ON p.id = sq.session_id
      JOIN app.activity_questions q ON q.id = sq.question_id
     WHERE p.slug = ${sessionSlug}
     ORDER BY sq.position
  `
  ).map((row: { source_key: string }) => row.source_key);
}

async function slotQuestionTypes(sessionSlug: string): Promise<string[]> {
  return (
    await sql`
    SELECT q.question_type
      FROM app.activity_session_questions sq
      JOIN app.practice_sessions p ON p.id = sq.session_id
      JOIN app.activity_questions q ON q.id = sq.question_id
     WHERE p.slug = ${sessionSlug}
     ORDER BY sq.position
  `
  ).map((row: { question_type: string }) => row.question_type);
}

async function snapshotSelectionState() {
  const slots = await sql`
    SELECT p.slug, sq.position, sq.configuration_version_id, q.source_key
      FROM app.activity_session_questions sq
      JOIN app.practice_sessions p ON p.id = sq.session_id
      JOIN app.activity_questions q ON q.id = sq.question_id
     WHERE p.activity_type = 'activity' AND p.student_id = ${studentId}
     ORDER BY p.slug, sq.position
  `;
  const cycles = (await sql`
    SELECT c.question_type, c.cycle_no, q.question_key
      FROM app.activity_selection_cycles c
      LEFT JOIN app.activity_selection_cycle_questions q ON q.cycle_id = c.id
     WHERE c.student_id = ${studentId}
     ORDER BY c.question_type, c.cycle_no, q.question_key
  `) as Array<{
    question_type: string;
    cycle_no: number;
    question_key: string | null;
  }>;
  return { slots: [...slots], cycles: [...cycles] };
}

function selectPackage(
  pool: QuestionPoolRow[],
  extra: Record<string, unknown> = {},
) {
  return client.db.transaction((tx) =>
    selectCategorizedQuestionPackage(tx, {
      studentId,
      scenarioId: fixture.scenarioId,
      pool,
      random: () => 0,
      ...extra,
    }),
  );
}

beforeAll(async () => {
  // Mutate only at run time: sibling test files share module evaluation and
  // compare DATABASE_URL against TEST_DATABASE_URL for isolation.
  process.env.DATABASE_URL = testUrl;
  sql = new Bun.SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await sql`DROP SCHEMA IF EXISTS "drizzle-orm-migrations" CASCADE`;
  await runMigrations(testUrl);
  client = createDatabaseClient(testUrl);
  studentId = (await createProfile(sql, 'student')).profileId;
  lecturerId = (await createProfile(sql, 'lecturer')).profileId;
  fixture = await createCategorizedFixture(12, {
    referenceAnswers: Array<string>(12).fill('True'),
  });
  conversationId = await seedSealedConversationConfig(fixture);
  await setObjectiveOutcomes(conversationId, CONFIRMED_EVIDENCE);
});

afterAll(async () => {
  unregisterDraftContextualRuleSet(fixture.configurationVersionId);
  if (previousFlag === undefined) delete process.env[FLAG];
  else process.env[FLAG] = previousFlag;
  process.env.DATABASE_URL = devUrl;
  await client?.close();
  await sql?.close();
});

describe('P12-A14/A15/A17 engineering hardening (DB-backed)', () => {
  test('A14 service-created session shows persisted authoritative question slots', async () => {
    delete process.env[FLAG];
    const created = await createSessionViaService(
      fixture,
      `p12-a14-service-${crypto.randomUUID()}`,
    );
    expect(created.ok).toBe(true);
    if (!created.ok)
      throw new Error(
        `createActivitySession failed: ${created.failure.code} ${created.failure.detail}`,
      );

    const sessionSlug = created.session.summary.status.sessionSlug;
    const slots = await slotQuestionKeys(sessionSlug);
    const types = await slotQuestionTypes(sessionSlug);
    expect(slots).toHaveLength(5);
    expect(types).toEqual([
      'true_false',
      'short_answer',
      'sentence_completion',
      'case_study',
      'case_study',
    ]);
    expect(created.session.progress.questions.map((q) => q.position)).toEqual([
      1, 2, 3, 4, 5,
    ]);

    const replay = await createSessionViaService(
      fixture,
      `p12-a14-service-${crypto.randomUUID()}`,
    );
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    const replaySlots = await slotQuestionKeys(
      replay.session.summary.status.sessionSlug,
    );
    expect(replaySlots).not.toEqual(slots);
    expect(new Set(replaySlots).size).toBe(5);
    for (let i = 0; i < CATEGORY_ORDER.length; i += 1) {
      const required = QUESTION_CATEGORY_QUORUM[CATEGORY_ORDER[i]!];
      expect(
        replaySlots.filter((_, idx) => types[idx] === CATEGORY_ORDER[i]).length,
      ).toBe(required);
    }
  });

  test('A14 deterministic selection consumes unused cycle keys then renews exhausted category', async () => {
    delete process.env[FLAG];
    const pool = await loadQuestionPool(
      client.db,
      fixture.configurationVersionId,
    );
    const first = await selectPackage(pool);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = await selectPackage(pool);
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    const firstKeys = first.slots.map((s) => s.questionKey);
    const secondKeys = second.slots.map((s) => s.questionKey);
    expect(firstKeys).not.toEqual(secondKeys);
    const types = new Map(
      pool.map((row) => [row.questionKey, row.questionType]),
    );
    for (let i = 0; i < 4; i += 1) {
      expect(types.get(secondKeys[i]!)).toBe(types.get(firstKeys[i]!));
    }
    expect(secondKeys[4]).not.toBe(firstKeys[4]);
    expect(types.get(firstKeys[4]!)).toBe('case_study');
    expect(types.get(secondKeys[4]!)).toBe('case_study');

    const cycles = (await sql`
      SELECT c.question_type, c.cycle_no, q.question_key
        FROM app.activity_selection_cycles c
        JOIN app.activity_selection_cycle_questions q ON q.cycle_id = c.id
       WHERE c.student_id = ${studentId}
       ORDER BY c.question_type, c.cycle_no, q.question_key
    `) as Array<{
      question_type: string;
      cycle_no: number;
      question_key: string;
    }>;
    expect(cycles.some((row) => Number(row.cycle_no) === 2)).toBe(true);
  });

  test('A14 default-OFF static bank ignores registered rules and client-supplied evidence', async () => {
    delete process.env[FLAG];
    const pool = await loadQuestionPool(
      client.db,
      fixture.configurationVersionId,
    );
    const before = await snapshotSelectionState();
    registerDraftContextualRuleSet(
      fixture.configurationVersionId,
      ruleSetFor(
        fixture,
        pool.map((r) => r.sourceKey!),
      ),
    );
    try {
      const result = await selectPackage(pool, {
        prerequisiteConversationSessionId: conversationId,
        configurationVersionId: fixture.configurationVersionId,
        scenarioSlug: fixture.scenarioSlug,
        clientEvidence: { verifiedFacts: [FACT_VEG] },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.slots).toHaveLength(5);
      const eligibleKeys = new Set(pool.map((r) => r.questionKey));
      expect(result.slots.every((s) => eligibleKeys.has(s.questionKey))).toBe(
        true,
      );
      const cycleKeys =
        await sql`SELECT count(*)::int AS n FROM app.activity_selection_cycle_questions`;
      expect(cycleKeys[0]!.n).toBeGreaterThan(0);
      expect(await snapshotSelectionState()).not.toEqual(before);
    } finally {
      unregisterDraftContextualRuleSet(fixture.configurationVersionId);
    }
  });

  test('A14 activated draft rules bind authoritative persisted conversation facts', async () => {
    const pool = await loadQuestionPool(
      client.db,
      fixture.configurationVersionId,
    );
    const caseStudySourceKeys = pool
      .filter((row) => row.questionType === 'case_study')
      .map((row) => row.sourceKey!);
    expect(caseStudySourceKeys).toHaveLength(3);

    process.env[FLAG] = 'true';
    registerDraftContextualRuleSet(
      fixture.configurationVersionId,
      ruleSetFor(fixture, caseStudySourceKeys, [
        {
          kind: 'verified_event',
          eventKey: EVENT_KITCHEN,
          outcomeKeys: [OUTCOME_CONFIRMED],
        },
      ]),
    );
    try {
      const confirmed = await selectPackage(pool, {
        prerequisiteConversationSessionId: conversationId,
        configurationVersionId: fixture.configurationVersionId,
        scenarioSlug: fixture.scenarioSlug,
      });
      expect(confirmed.ok).toBe(true);
      if (!confirmed.ok) return;

      await setObjectiveOutcomes(conversationId, INVALIDATED_EVIDENCE, 1);
      const staleVersion = await selectPackage(pool, {
        prerequisiteConversationSessionId: conversationId,
        configurationVersionId: fixture.configurationVersionId,
        scenarioSlug: fixture.scenarioSlug,
      });
      expect(staleVersion.ok).toBe(false);
      if (!staleVersion.ok) {
        expect(staleVersion.failure.status).toBe(409);
        expect(staleVersion.failure.code).toBe('READINESS_FAILED');
        expect(staleVersion.failure.issues?.[0]?.code).toBe(
          'CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES',
        );
      }

      await setObjectiveOutcomes(conversationId, INVALIDATED_EVIDENCE);
      const invalidated = await selectPackage(pool, {
        prerequisiteConversationSessionId: conversationId,
        configurationVersionId: fixture.configurationVersionId,
        scenarioSlug: fixture.scenarioSlug,
      });
      expect(invalidated.ok).toBe(false);
      if (!invalidated.ok) {
        expect(invalidated.failure).toEqual(
          contextualInsufficientCategoryFailure('case_study', 2, 0).failure,
        );
      }
    } finally {
      unregisterDraftContextualRuleSet(fixture.configurationVersionId);
      delete process.env[FLAG];
      await setObjectiveOutcomes(conversationId, CONFIRMED_EVIDENCE);
    }
  });

  test('A15 unknown dependencies and wrong-scenario rule sets fail closed', async () => {
    const pool = await loadQuestionPool(
      client.db,
      fixture.configurationVersionId,
    );
    process.env[FLAG] = 'true';
    try {
      const unknownFact = ruleSetFor(
        fixture,
        [pool[0]!.sourceKey!],
        [{ kind: 'verified_fact', factKey: 'nonexistent_fact' }],
      );
      expect(validateContextualRuleSet(unknownFact)).toEqual([]);
      registerDraftContextualRuleSet(
        fixture.configurationVersionId,
        unknownFact,
      );
      const badFact = await selectPackage(pool, {
        prerequisiteConversationSessionId: conversationId,
        configurationVersionId: fixture.configurationVersionId,
        scenarioSlug: fixture.scenarioSlug,
      });
      expect(badFact.ok).toBe(false);
      if (!badFact.ok) {
        expect(badFact.failure.issues?.[0]?.code).toBe(
          'CONTEXTUAL_ELIGIBILITY_UNKNOWN_FACT_KEY',
        );
      }
      unregisterDraftContextualRuleSet(fixture.configurationVersionId);

      const wrongScenario = ruleSetFor(fixture, [pool[0]!.sourceKey!]);
      wrongScenario.rules[0]!.scenarioSlug = 'unrelated-scenario';
      registerDraftContextualRuleSet(
        fixture.configurationVersionId,
        wrongScenario,
      );
      const badScenario = await selectPackage(pool, {
        prerequisiteConversationSessionId: conversationId,
        configurationVersionId: fixture.configurationVersionId,
        scenarioSlug: fixture.scenarioSlug,
      });
      expect(badScenario.ok).toBe(false);
      if (!badScenario.ok) {
        expect(badScenario.failure.issues?.[0]?.code).toBe(
          'CONTEXTUAL_ELIGIBILITY_INVALID_RULE_CONFIGURATION',
        );
      }
      unregisterDraftContextualRuleSet(fixture.configurationVersionId);

      registerDraftContextualRuleSet(
        fixture.configurationVersionId,
        ruleSetFor(fixture, [pool[0]!.sourceKey!]),
      );
      const missingConversation = await selectPackage(pool, {
        prerequisiteConversationSessionId: crypto.randomUUID(),
        configurationVersionId: fixture.configurationVersionId,
        scenarioSlug: fixture.scenarioSlug,
      });
      expect(missingConversation.ok).toBe(false);
      if (!missingConversation.ok) {
        expect(missingConversation.failure.issues?.[0]?.code).toBe(
          'CONTEXTUAL_ELIGIBILITY_INVALID_RULE_CONFIGURATION',
        );
      }
    } finally {
      unregisterDraftContextualRuleSet(fixture.configurationVersionId);
      delete process.env[FLAG];
    }
  });

  test('A15 required conversation prerequisite blocks service creation without completed conversation', async () => {
    delete process.env[FLAG];
    const otherUnit = await createPublishedActivityFixture(sql, {
      questionCount: 5,
      questionTypes: questionTypesFor(5),
      questionBankMode: 'categorized',
      lecturerProfileId: lecturerId,
    });
    const blocked = await createSessionViaService(
      otherUnit,
      `p12-a15-no-prereq-${crypto.randomUUID()}`,
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok)
      expect(blocked.failure.code).toBe('CONVERSATION_PREREQUISITE_REQUIRED');
  });

  test('A17 answer keys and private guest notes never leak in session detail', async () => {
    delete process.env[FLAG];
    const created = await createSessionViaService(
      fixture,
      `p12-a17-leak-${crypto.randomUUID()}`,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const serialized = JSON.stringify(created.session);
    expect(serialized).not.toContain('True');
    expect(serialized).not.toContain(
      'SYNTHETIC_PRIVATE_GUEST_TEXT_DO_NOT_LEAK',
    );
    expect(
      created.session.progress.questions.every(
        (q) => !('referenceAnswer' in q),
      ),
    ).toBe(true);
    expect(
      created.session.progress.questions.every((q) => !('answerKey' in q)),
    ).toBe(true);

    const detail = await loadActivitySessionDetail(client.db, {
      studentId,
      sessionSlug: created.session.summary.status.sessionSlug,
    });
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(JSON.stringify(detail.session)).not.toContain(
        'SYNTHETIC_PRIVATE_GUEST_TEXT_DO_NOT_LEAK',
      );
      expect(detail.session.progress.questions).toHaveLength(5);
    }
  });
});
