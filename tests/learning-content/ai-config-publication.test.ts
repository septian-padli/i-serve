import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  checkActivityReadiness,
  getActivityConfig,
  publishActivityConfig,
} from '../../src/features/learning-content/activity-config-service';
import {
  evaluateScenarioReadiness,
  isSyntheticPublicationTuple,
} from '../../src/features/learning-content/readiness';
import { registerSyntheticProvenance } from '../../src/features/conversation/synthetic-provenance';
import { createDatabaseFacade } from '../../src/infrastructure/database/client';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { randomSuffix } from '../database/helpers';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

let sql: SQL;
let dbClient: DatabaseClient;

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  dbClient = createDatabaseClient(testUrl);
}, 60_000);

afterAll(async () => {
  await dbClient.close();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

async function createConversationDraft(options: {
  unitTitle: string;
  aiConfigurationVersionId?: string | null;
}): Promise<{ unitSlug: string; scenarioSlug: string; versionId: string }> {
  const suffix = randomSuffix();
  const unitSlug = `ai-config-unit-${suffix}`;
  const scenarioSlug = `ai-config-scenario-${suffix}`;
  const [unit] = await sql`
    INSERT INTO app.learning_units (slug) VALUES (${unitSlug}) RETURNING id
  `;
  const [unitVersion] = await sql`
    INSERT INTO app.learning_unit_versions
      (unit_id, version_no, sealed_at, title, summary, objectives, materials)
    VALUES (
      ${unit.id}, 1, now(), ${options.unitTitle}, 'AI config test unit.',
      ${[{ key: 'u1', text: 'Describe dishes.' }]}::jsonb,
      ${{ schemaVersion: 1, type: 'doc', content: [] }}::jsonb
    )
    RETURNING id
  `;
  await sql`
    UPDATE app.learning_units
       SET published_version_id = ${unitVersion.id}
     WHERE id = ${unit.id}
  `;
  const [scenario] = await sql`
    INSERT INTO app.scenarios (unit_id, slug)
    VALUES (${unit.id}, ${scenarioSlug}) RETURNING id
  `;
  await sql`
    INSERT INTO app.scenario_versions
      (scenario_id, version_no, sealed_at, title, summary, objectives, context)
    VALUES (
      ${scenario.id}, 1, now(), 'Scenario', 'AI config scenario.',
      ${[{ key: 's1', text: 'Greet the guest.' }]}::jsonb,
      ${{ schemaVersion: 1, publicContext: { setting: 'Restaurant' } }}::jsonb
    )
  `;
  const [configuration] = await sql`
    INSERT INTO app.activity_configurations (scenario_id, activity_type)
    VALUES (${scenario.id}, 'conversation') RETURNING id
  `;
  const [version] = await sql`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (
      ${configuration.id}, 1, 'conversation',
      ${options.aiConfigurationVersionId ?? null}
    )
    RETURNING id
  `;
  await sql`
    INSERT INTO app.conversation_configurations
      (configuration_version_id, initiator, guest_profile, student_role,
       meaning, reference_dialogues, rules, simulation_facts,
       simulation_events, adaptive_prompts, objective_rules)
    VALUES (
      ${version.id}, 'student', ${{ name: 'Guest' }}::jsonb, 'waiter',
      'Take an order.', ${[]}::jsonb, ${[]}::jsonb, ${{}}::jsonb,
      ${[]}::jsonb, ${[]}::jsonb,
      ${[
        {
          objectiveKey: 'greet',
          rule: 'Greet the guest and confirm the order.',
          required: true,
        },
      ]}::jsonb
    )
  `;
  return { unitSlug, scenarioSlug, versionId: version.id };
}

async function insertAiBundle(
  options: {
    activityType?: 'conversation' | 'activity' | 'vocab_focus';
    sealedAt?: Date | null;
    rubricSealedAt?: Date | null;
    configurationKey?: string;
    sourceReference?: string;
    withCriteria?: boolean;
  } = {},
): Promise<{ aiConfigurationVersionId: string; rubricVersionId: string }> {
  const suffix = randomSuffix();
  const activityType = options.activityType ?? 'conversation';
  const [rubric] = await sql`
    INSERT INTO app.rubric_versions
      (activity_type, rubric_key, version_no, label, source_reference,
       score_min, score_max, formula_key)
    VALUES (
      ${activityType}, ${`publish-rubric-${suffix}`}, 1,
      'Publication rubric',
      ${options.sourceReference ?? 'academic-source'},
      '0', '100', 'cefr-weighted-v1'
    )
    RETURNING id
  `;
  const criteria =
    activityType === 'conversation'
      ? [
          ['coherence', 'Overall Oral Production', '15'],
          ['fluency', 'Fluency', '20'],
          ['pronunciation', 'Pronunciation', '15'],
          ['grammar', 'Grammar', '15'],
          ['vocabulary', 'Vocabulary', '15'],
          ['interaction', 'Interaction', '20'],
        ]
      : activityType === 'activity'
        ? [
            ['true_false', 'True / False', '30'],
            ['short_answer', 'Short Answer', '30'],
            ['sentence_completion', 'Completion', '20'],
            ['case_study', 'Case Study', '20'],
          ]
        : [['pronunciation', 'Pronunciation', '100']];
  for (
    let index = 0;
    options.withCriteria !== false && index < criteria.length;
    index += 1
  ) {
    const [key, label, weight] = criteria[index];
    await sql`
      INSERT INTO app.rubric_criteria
        (rubric_version_id, criterion_key, label, position, required,
         rating_min, rating_max, rating_step, weight, descriptors)
      VALUES (
        ${rubric.id}, ${key}, ${label}, ${index + 1}, true,
        1, 6, 1, ${weight}, ${{}}::jsonb
      )
    `;
  }
  if (options.rubricSealedAt !== null) {
    await sql`
      UPDATE app.rubric_versions SET sealed_at = now() WHERE id = ${rubric.id}
    `;
  }
  const digest = new Bun.CryptoHasher('sha256')
    .update(`ai-bundle-${suffix}`)
    .digest('hex');
  const [bundle] = await sql`
    INSERT INTO app.ai_configuration_versions
      (activity_type, configuration_key, version_no, rubric_version_id,
       capabilities, config_digest, sealed_at)
    VALUES (
      ${activityType},
      ${options.configurationKey ?? `ai-bundle-${suffix}`},
      1,
      ${rubric.id},
      ${{ schemaVersion: 1 }}::jsonb,
      ${digest},
      ${options.sealedAt === null ? null : new Date()}
    )
    RETURNING id
  `;
  return {
    aiConfigurationVersionId: bundle.id,
    rubricVersionId: rubric.id,
  };
}

describe('P07 AI configuration publication binding', () => {
  test('readiness reports missing and invalid AI configuration without writing a bundle', async () => {
    const draft = await createConversationDraft({
      unitTitle: 'Academic Readiness Unit',
    });
    const [beforeCount] = (await sql`
      SELECT count(*)::int AS count FROM app.ai_configuration_versions
    `) as Array<{ count: number }>;
    const blocked = await checkActivityReadiness(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(blocked.ok).toBe(true);
    if (!blocked.ok) return;
    expect(blocked.readiness.ready).toBe(false);
    expect(blocked.readiness.issues).toContainEqual(
      expect.objectContaining({
        code: 'AI_CONFIGURATION_REQUIRED',
        path: 'configuration.aiConfigurationVersionId',
      }),
    );
    const [afterCount] = (await sql`
      SELECT count(*)::int AS count FROM app.ai_configuration_versions
    `) as Array<{ count: number }>;
    expect(afterCount?.count).toBe(beforeCount?.count);
    const editable = await getActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(editable.ok).toBe(true);
    const unsealedBundle = await insertAiBundle({ sealedAt: null });
    await sql`
      UPDATE app.activity_configuration_versions
         SET ai_configuration_version_id = ${unsealedBundle.aiConfigurationVersionId}
       WHERE id = ${draft.versionId}
    `;
    const invalid = await checkActivityReadiness(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(invalid.ok).toBe(true);
    if (!invalid.ok) return;
    expect(invalid.readiness.ready).toBe(false);
    expect(invalid.readiness.issues).toContainEqual(
      expect.objectContaining({
        code: 'AI_CONFIGURATION_INVALID',
        path: 'configuration.aiConfigurationVersionId',
      }),
    );
  });
  test('scenario readiness reports publication AI binding issues per activity without blocking scenario metadata', async () => {
    const draft = await createConversationDraft({
      unitTitle: 'Non-Synthetic Scenario Readiness Unit',
    });
    const [scenario] = (await sql`
      SELECT s.id
        FROM app.scenarios s
        JOIN app.learning_units u ON u.id = s.unit_id
       WHERE u.slug = ${draft.unitSlug}
         AND s.slug = ${draft.scenarioSlug}
    `) as Array<{ id: string }>;
    const readiness = await evaluateScenarioReadiness(
      dbClient.db,
      scenario!.id,
    );
    expect(readiness).not.toBeNull();
    if (!readiness) return;
    const conversation = readiness.activities.find(
      (activity) => activity.activityType === 'conversation',
    );
    expect(conversation?.ready).toBe(false);
    expect(conversation?.issues).toContainEqual(
      expect.objectContaining({
        code: 'AI_CONFIGURATION_REQUIRED',
        path: 'configuration.aiConfigurationVersionId',
      }),
    );
    expect(readiness.ready).toBe(true);
  });
  test('title label alone never creates synthetic readiness or a synthetic bundle', async () => {
    const draft = await createConversationDraft({
      unitTitle: '[SYNTHETIC] Readiness Synthetic Unit',
    });
    const [beforeCount] = (await sql`
      SELECT count(*)::int AS count FROM app.ai_configuration_versions
    `) as Array<{ count: number }>;
    const readiness = await checkActivityReadiness(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(readiness.ok).toBe(true);
    if (!readiness.ok) return;
    expect(readiness.readiness.ready).toBe(false);
    expect(readiness.readiness.issues).toContainEqual(
      expect.objectContaining({ code: 'AI_CONFIGURATION_REQUIRED' }),
    );
    const [afterCount] = (await sql`
      SELECT count(*)::int AS count FROM app.ai_configuration_versions
    `) as Array<{ count: number }>;
    expect(afterCount?.count).toBe(beforeCount?.count);
  });
  test('publishes trusted synthetic provenance with a sealed synthetic bundle', async () => {
    await insertAiBundle({
      configurationKey: `unrelated-real-${randomSuffix()}`,
      sourceReference: 'real-source-unrelated',
    });
    const bundle = await insertAiBundle({
      configurationKey: `synthetic-default-conversation-${randomSuffix()}`,
      sourceReference: 'synthetic-publication-test',
    });
    const draft = await createConversationDraft({
      unitTitle: '[SYNTHETIC] AI Config Unit',
      aiConfigurationVersionId: bundle.aiConfigurationVersionId,
    });
    const [unitRow] = (await sql`
      SELECT published_version_id FROM app.learning_units WHERE slug = ${draft.unitSlug}
    `) as Array<{ published_version_id: string }>;
    const [scenarioRow] = (await sql`
      SELECT id FROM app.scenarios WHERE slug = ${draft.scenarioSlug}
    `) as Array<{ id: string }>;
    const [scenarioVersion] = (await sql`
      SELECT id FROM app.scenario_versions WHERE scenario_id = ${scenarioRow.id}
    `) as Array<{ id: string }>;
    const before = await getActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const published = await publishActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
      before.etag,
    );
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    await registerSyntheticProvenance(createDatabaseFacade(sql), {
      activityType: 'conversation',
      unitVersionId: unitRow.published_version_id,
      scenarioVersionId: scenarioVersion.id,
      configurationVersionId: draft.versionId,
      aiConfigurationVersionId: bundle.aiConfigurationVersionId,
      rubricVersionId: bundle.rubricVersionId,
      registeredBy: 'server:test-fixture',
    });
    const aiConfigId =
      published.config.published?.aiConfigurationVersionId ?? null;
    expect(aiConfigId).toBe(bundle.aiConfigurationVersionId);
    const [bundleRow] = await sql`
      SELECT configuration_key, sealed_at, rubric_version_id
        FROM app.ai_configuration_versions
       WHERE id = ${aiConfigId}
    `;
    expect(bundleRow.sealed_at).not.toBeNull();
    expect(bundleRow.configuration_key).toStartWith(
      'synthetic-default-conversation',
    );
    const [rubric] = await sql`
      SELECT source_reference, sealed_at
        FROM app.rubric_versions
       WHERE id = ${bundleRow.rubric_version_id}
    `;
    expect(rubric.sealed_at).not.toBeNull();
    expect(rubric.source_reference).toStartWith('synthetic');
    // Publication is immutable: the sealed configuration cannot be mutated.
    let message = '';
    try {
      await sql`
        UPDATE app.activity_configuration_versions
           SET sealed_at = NULL
         WHERE id = ${draft.versionId}
      `;
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('immutable');
  });

  test('refuses to publish non-synthetic content without an explicit AI configuration', async () => {
    const draft = await createConversationDraft({
      unitTitle: 'Academic Conversation Unit',
    });
    const before = await getActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const published = await publishActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
      before.etag,
    );
    expect(published.ok).toBe(false);
    if (published.ok) return;
    expect(published.failure.status).toBe(409);
    expect(published.failure.code).toBe('READINESS_FAILED');
    expect(published.failure.issues).toContainEqual(
      expect.objectContaining({
        code: 'AI_CONFIGURATION_REQUIRED',
        path: 'configuration.aiConfigurationVersionId',
      }),
    );
    const [row] = await sql`
      SELECT sealed_at FROM app.activity_configuration_versions
       WHERE id = ${draft.versionId}
    `;
    expect(row.sealed_at).toBeNull();
    const [pointer] = await sql`
      SELECT ac.published_version_id
        FROM app.activity_configurations ac
        JOIN app.scenarios s ON s.id = ac.scenario_id
        JOIN app.learning_units u ON u.id = s.unit_id
       WHERE u.slug = ${draft.unitSlug} AND s.slug = ${draft.scenarioSlug}
    `;
    expect(pointer.published_version_id).toBeNull();
  });

  test('ignores an unsealed unit draft title when classifying synthetic content', async () => {
    const draft = await createConversationDraft({
      unitTitle: 'Academic Conversation Unit',
    });
    const [unit] = (await sql`
      SELECT id FROM app.learning_units WHERE slug = ${draft.unitSlug}
    `) as Array<{ id: string }>;
    await sql`
      INSERT INTO app.learning_unit_versions
        (unit_id, version_no, sealed_at, title, summary, objectives, materials)
      VALUES (
        ${unit.id}, 2, NULL, '[SYNTHETIC] Draft Spoof',
        'Unsealed draft must not control publication classification.',
        ${[{ key: 'u1', text: 'Describe dishes.' }]}::jsonb,
        ${{ schemaVersion: 1, type: 'doc', content: [] }}::jsonb
      )
    `;
    const before = await getActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const published = await publishActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
      before.etag,
    );
    expect(published.ok).toBe(false);
    if (published.ok) return;
    expect(published.failure.issues).toContainEqual(
      expect.objectContaining({
        code: 'AI_CONFIGURATION_REQUIRED',
        path: 'configuration.aiConfigurationVersionId',
      }),
    );
  });

  test('content titled [SYNTHETIC] without provenance cannot obtain synthetic classification', async () => {
    const bundle = await insertAiBundle({
      configurationKey: `synthetic-default-conversation-${randomSuffix()}`,
      sourceReference: 'synthetic-publication-test',
    });
    const draft = await createConversationDraft({
      unitTitle: 'Academic Conversation Unit',
      aiConfigurationVersionId: bundle.aiConfigurationVersionId,
    });
    const before = await getActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const published = await publishActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
      before.etag,
    );
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    const [unitRow] = (await sql`
      SELECT published_version_id FROM app.learning_units WHERE slug = ${draft.unitSlug}
    `) as Array<{ published_version_id: string }>;
    const [scenarioRow] = (await sql`
      SELECT id FROM app.scenarios WHERE slug = ${draft.scenarioSlug}
    `) as Array<{ id: string }>;
    const [scenarioVersion] = (await sql`
      SELECT id FROM app.scenario_versions WHERE scenario_id = ${scenarioRow.id}
    `) as Array<{ id: string }>;
    expect(
      await isSyntheticPublicationTuple(createDatabaseFacade(sql), {
        activityType: 'conversation',
        unitVersionId: unitRow.published_version_id,
        scenarioVersionId: scenarioVersion.id,
        configurationVersionId: draft.versionId,
        aiConfigurationVersionId: bundle.aiConfigurationVersionId,
        rubricVersionId: bundle.rubricVersionId,
      }),
    ).toBe(false);
  });

  test('rejects a sealed rubric without criteria as an invalid AI configuration', async () => {
    const bundle = await insertAiBundle({ withCriteria: false });
    const draft = await createConversationDraft({
      unitTitle: 'Academic Empty Rubric Unit',
      aiConfigurationVersionId: bundle.aiConfigurationVersionId,
    });
    const readiness = await checkActivityReadiness(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(readiness.ok).toBe(true);
    if (!readiness.ok) return;
    expect(readiness.readiness.ready).toBe(false);
    expect(readiness.readiness.issues).toContainEqual(
      expect.objectContaining({
        code: 'AI_CONFIGURATION_INVALID',
        path: 'configuration.aiConfigurationVersionId',
      }),
    );
  });
  test('rejects an unsealed or mis-typed AI configuration with a clear readiness issue', async () => {
    const unsealed = await insertAiBundle({ sealedAt: null });
    const draft = await createConversationDraft({
      unitTitle: '[SYNTHETIC] Publication Validation Unit',
      aiConfigurationVersionId: unsealed.aiConfigurationVersionId,
    });
    const before = await getActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const published = await publishActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
      before.etag,
    );
    expect(published.ok).toBe(false);
    if (published.ok) return;
    expect(published.failure.code).toBe('READINESS_FAILED');
    expect(published.failure.issues).toContainEqual(
      expect.objectContaining({
        code: 'AI_CONFIGURATION_INVALID',
        path: 'configuration.aiConfigurationVersionId',
      }),
    );
  });

  test('readiness and publish agree for complete non-synthetic content with a sealed AI configuration', async () => {
    const draft = await createConversationDraft({
      unitTitle: 'Academic Ready Publication Unit',
    });
    const bundle = await insertAiBundle();
    await sql`
      UPDATE app.activity_configuration_versions
         SET ai_configuration_version_id = ${bundle.aiConfigurationVersionId}
       WHERE id = ${draft.versionId}
    `;
    const readiness = await checkActivityReadiness(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(readiness.ok).toBe(true);
    if (!readiness.ok) return;
    expect(readiness.readiness.ready).toBe(true);
    expect(readiness.readiness.issues).toEqual([]);

    const before = await getActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const published = await publishActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
      before.etag,
    );
    expect(published.ok).toBe(true);
  });
  test('rejects a sealed AI configuration whose rubric is still unsealed', async () => {
    const bundle = await insertAiBundle({ rubricSealedAt: null });
    const draft = await createConversationDraft({
      unitTitle: '[SYNTHETIC] Rubric Seal Test Unit',
      aiConfigurationVersionId: bundle.aiConfigurationVersionId,
    });
    const before = await getActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
    );
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const published = await publishActivityConfig(
      dbClient.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'conversation',
      before.etag,
    );
    expect(published.ok).toBe(false);
    if (published.ok) return;
    expect(published.failure.issues).toContainEqual(
      expect.objectContaining({
        code: 'AI_CONFIGURATION_INVALID',
        path: 'configuration.aiConfigurationVersionId',
      }),
    );
  });
});
