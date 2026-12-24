import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import {
  CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG,
  CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
  contextualInsufficientCategoryFailure,
  registerDraftContextualRuleSet,
  unregisterDraftContextualRuleSet,
} from '../../src/features/learning-content/contextual-eligibility';
import { selectCategorizedQuestionPackage } from '../../src/features/activity/question-selection';
import { loadQuestionPool } from '../../src/features/learning-content/question-eligibility';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from './helpers/sealed-activity-fixture';
import { createProfile, createSealedAiBundle } from '../database/helpers';
import { createConversationSessionFixture } from './helpers/conversation-fixture';

const testUrl = process.env.TEST_DATABASE_URL;
const devUrl = process.env.DATABASE_URL;
if (!testUrl || !devUrl)
  throw new Error('TEST_DATABASE_URL and DATABASE_URL are required');
assertIsolatedTestDatabase(testUrl, devUrl);
const previousFlag = process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG];

let sql: SQL;
let client: ReturnType<typeof createDatabaseClient>;
let studentId: string;
let lecturerId: string;
let fixture: SealedActivityFixture;

beforeAll(async () => {
  // Mutate only at run time: sibling test files share module evaluation and
  // compare DATABASE_URL against TEST_DATABASE_URL for isolation.
  process.env.DATABASE_URL = testUrl;
  sql = new Bun.SQL(testUrl);
  await runMigrations(testUrl);
  client = createDatabaseClient(testUrl);
  studentId = (await createProfile(sql, 'student')).profileId;
  lecturerId = (await createProfile(sql, 'lecturer')).profileId;
  fixture = await createPublishedActivityFixture(sql, {
    questionCount: 12,
    showQuestionText: true,
    questionTypes: [
      ...Array<string>(3).fill('true_false'),
      ...Array<string>(3).fill('short_answer'),
      ...Array<string>(3).fill('sentence_completion'),
      ...Array<string>(3).fill('case_study'),
    ],
    questionBankMode: 'categorized',
    lecturerProfileId: lecturerId,
  });
});

afterAll(async () => {
  unregisterDraftContextualRuleSet(fixture.configurationVersionId);
  if (previousFlag === undefined)
    delete process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG];
  else process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG] = previousFlag;
  process.env.DATABASE_URL = devUrl;
  client?.close();
  await sql?.close();
});

describe('P12 contextual eligibility in categorized selection (DB-backed)', () => {
  test('static bank unchanged with default OFF', async () => {
    const pool = await loadQuestionPool(
      client.db,
      fixture.configurationVersionId,
    );
    const result = await client.db.transaction(async (tx) =>
      selectCategorizedQuestionPackage(tx, {
        studentId,
        scenarioId: fixture.scenarioId,
        pool,
        random: () => 0,
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.slots).toHaveLength(5);
      for (const slot of result.slots) {
        expect(Object.keys(slot).sort()).toEqual([
          'position',
          'questionId',
          'questionKey',
          'questionType',
        ]);
      }
    }
  });

  test('fails atomically with localized actionable state when enabled rules exhaust a category quorum', async () => {
    const pool = await loadQuestionPool(
      client.db,
      fixture.configurationVersionId,
    );
    const conversationId = await createFixtureConversation();
    const sourceKeyUnderTest = (
      await sql`SELECT source_key FROM app.activity_questions WHERE configuration_version_id = ${fixture.configurationVersionId} ORDER BY position LIMIT 1 OFFSET 1`
    )[0].source_key as string;

    process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG] = 'true';
    registerDraftContextualRuleSet(fixture.configurationVersionId, {
      schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
      rules: [
        {
          schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
          sourceKey: `${sourceKeyUnderTest.slice(0, -1)}10`,
          scenarioSlug: fixture.scenarioSlug,
          requires: [
            { kind: 'verified_fact', factKey: 'kitchen_chicken_verification' },
          ],
        },
        {
          schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
          sourceKey: `${sourceKeyUnderTest.slice(0, -1)}11`,
          scenarioSlug: fixture.scenarioSlug,
          requires: [
            { kind: 'verified_fact', factKey: 'kitchen_chicken_verification' },
          ],
        },
        {
          schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
          sourceKey: `${sourceKeyUnderTest.slice(0, -1)}12`,
          scenarioSlug: fixture.scenarioSlug,
          requires: [
            { kind: 'verified_fact', factKey: 'kitchen_chicken_verification' },
          ],
        },
      ],
    });
    try {
      const result = await client.db.transaction(async (tx) =>
        selectCategorizedQuestionPackage(tx, {
          studentId,
          scenarioId: fixture.scenarioId,
          pool,
          random: () => 0,
          prerequisiteConversationSessionId: conversationId,
          configurationVersionId: fixture.configurationVersionId,
          scenarioSlug: fixture.scenarioSlug,
        }),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.failure).toEqual(
          contextualInsufficientCategoryFailure('case_study', 2, 0).failure,
        );
      }
    } finally {
      unregisterDraftContextualRuleSet(fixture.configurationVersionId);
      delete process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG];
    }
  });
  test('fails closed when a registered rule set targets another scenario', async () => {
    const pool = await loadQuestionPool(
      client.db,
      fixture.configurationVersionId,
    );
    const conversationId = await createFixtureConversation();
    process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG] = 'true';
    registerDraftContextualRuleSet(fixture.configurationVersionId, {
      schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
      rules: [
        {
          schemaVersion: CONTEXTUAL_ELIGIBILITY_SCHEMA_VERSION,
          sourceKey: 'ANY-SOURCE-KEY',
          scenarioSlug: 'another-scenario',
          requires: [
            { kind: 'verified_fact', factKey: 'kitchen_chicken_verification' },
          ],
        },
      ],
    });
    try {
      const result = await client.db.transaction(async (tx) =>
        selectCategorizedQuestionPackage(tx, {
          studentId,
          scenarioId: fixture.scenarioId,
          pool,
          prerequisiteConversationSessionId: conversationId,
          configurationVersionId: fixture.configurationVersionId,
          scenarioSlug: fixture.scenarioSlug,
        }),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.failure.code).toBe('READINESS_FAILED');
        expect(result.failure.issues?.[0]?.code).toBe(
          'CONTEXTUAL_ELIGIBILITY_INVALID_RULE_CONFIGURATION',
        );
      }
    } finally {
      unregisterDraftContextualRuleSet(fixture.configurationVersionId);
      delete process.env[CONTEXTUAL_ELIGIBILITY_ACTIVATION_FLAG];
    }
  });
});

async function createFixtureConversation(): Promise<string> {
  const [existingActivity] = await sql`
    SELECT id FROM app.activity_configurations
     WHERE scenario_id = ${fixture.scenarioId} AND activity_type = 'conversation'
     LIMIT 1
  `;
  if (!existingActivity) {
    const ai = await createSealedAiBundle(sql, 'conversation');
    const [activity] = await sql`
      INSERT INTO app.activity_configurations (scenario_id, activity_type)
      VALUES (${fixture.scenarioId}, 'conversation') RETURNING id
    `;
    const [version] = await sql`
      INSERT INTO app.activity_configuration_versions
        (configuration_id, version_no, activity_type, ai_configuration_version_id)
      VALUES (${activity.id}, 1, 'conversation', ${ai.aiConfigurationVersionId})
      RETURNING id
    `;
    await sql`
      INSERT INTO app.conversation_configurations
        (configuration_version_id, initiator, guest_profile, student_role, simulation_facts)
      VALUES (
        ${version.id}, 'ai', '{"name":"[SYNTHETIC] Guest"}'::jsonb, 'waiter',
        ${{ kitchen_chicken_verification: { key: 'kitchen_chicken_verification', value: 'confirmed' } }}::jsonb
      )
    `;
    await sql`UPDATE app.activity_configuration_versions SET sealed_at = now() WHERE id = ${version.id}`;
    await sql`UPDATE app.activity_configurations SET published_version_id = ${version.id}, enabled = true WHERE id = ${activity.id}`;
  }
  const { sessionId } = await createConversationSessionFixture(sql, {
    studentProfileId: studentId,
    unitVersionId: fixture.unitVersionId,
    scenarioVersionId: fixture.scenarioVersionId,
    scenarioId: fixture.scenarioId,
  });
  return sessionId;
}
