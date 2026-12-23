import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { evaluateActivityPublicationReadiness } from '../../src/features/learning-content/readiness';
import { validateAiConfigurationBinding } from '../../src/features/learning-content/readiness';
import { isSyntheticFixture } from '../../src/features/conversation/policy-gate';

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

function randomSuffix(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
}

async function createSealedUnitAndScenario(unitTitle: string) {
  const suffix = randomSuffix();
  const [unit] = (await sql`
    INSERT INTO app.learning_units (slug) VALUES (${`r21-06-unit-${suffix}`})
    RETURNING id
  `) as Array<{ id: string }>;
  const [unitVersion] = (await sql`
    INSERT INTO app.learning_unit_versions
      (unit_id, version_no, sealed_at, title, summary, objectives, materials)
    VALUES (
      ${unit.id}, 1, now(), ${unitTitle}, 'Synthetic classification test.',
      ${[{ key: 'u1', text: 'Describe dishes.' }]}::jsonb,
      ${{ schemaVersion: 1, type: 'doc', content: [] }}::jsonb
    )
    RETURNING id
  `) as Array<{ id: string }>;
  await sql`
    UPDATE app.learning_units SET published_version_id = ${unitVersion.id}
     WHERE id = ${unit.id}
  `;
  const [scenario] = (await sql`
    INSERT INTO app.scenarios (unit_id, slug)
    VALUES (${unit.id}, ${`r21-06-scenario-${suffix}`})
    RETURNING id
  `) as Array<{ id: string }>;
  return {
    unitId: unit.id,
    unitVersionId: unitVersion.id,
    scenarioId: scenario.id,
  };
}

async function insertSealedBundle(options: {
  configurationKey: string;
  sourceReference: string;
  rubricLabel: string;
}) {
  const [rubric] = (await sql`
    INSERT INTO app.rubric_versions
      (activity_type, rubric_key, version_no, label, source_reference,
       score_min, score_max, formula_key, sealed_at)
    VALUES (
      'conversation', ${`r21-06-rubric-${randomSuffix()}`}, 1,
      ${options.rubricLabel}, ${options.sourceReference},
      '0', '100', 'cefr-weighted-v1', NULL
    )
    RETURNING id
  `) as Array<{ id: string }>;
  await sql`
    INSERT INTO app.rubric_criteria
      (rubric_version_id, criterion_key, label, weight, required, position)
    VALUES (${rubric.id}, 'coherence', 'Coherence', 15, true, 1)
  `;
  await sql`
    UPDATE app.rubric_versions SET sealed_at = now() WHERE id = ${rubric.id}
  `;
  const [config] = (await sql`
    INSERT INTO app.ai_configuration_versions
      (activity_type, configuration_key, version_no, rubric_version_id,
       capabilities, config_digest, sealed_at)
    VALUES (
      'conversation', ${options.configurationKey}, 1,
      ${rubric.id}, '{}'::jsonb,
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      now()
    )
    RETURNING id
  `) as Array<{ id: string }>;
  return { rubricId: rubric.id, configId: config.id };
}

describe('R21-06 mutable synthetic label and authoritative classification', () => {
  test('sealed publication classification uses the unit title, not an unsealed draft title', async () => {
    const sealed = await createSealedUnitAndScenario(
      'Real Hospitality Conversation Unit',
    );
    await sql`
      INSERT INTO app.learning_unit_versions
        (unit_id, version_no, sealed_at, title, summary, objectives, materials)
      VALUES (
        ${sealed.unitId}, 2, NULL, '[SYNTHETIC] Draft Spoof',
        'Unsealed draft must not control classification.',
        ${[{ key: 'u1', text: 'Describe dishes.' }]}::jsonb,
        ${{ schemaVersion: 1, type: 'doc', content: [] }}::jsonb
      )
    `;
    const readiness = await evaluateActivityPublicationReadiness(
      dbClient.db,
      sealed.scenarioId,
      'conversation',
    );
    expect(readiness.syntheticContent).toBe(false);
    expect(readiness.needsSyntheticDefault).toBe(false);
    expect(readiness.ready).toBe(false);
    expect(readiness.issues.map((issue) => issue.code)).toContain(
      'AI_CONFIGURATION_REQUIRED',
    );
  });

  test('authoritative synthetic classification comes from sealed config key or rubric source, not the title', async () => {
    const realTitle = await createSealedUnitAndScenario(
      'Real Hospitality Conversation Unit',
    );
    const syntheticTitle = await createSealedUnitAndScenario(
      '[SYNTHETIC] Fixture Conversation Unit',
    );
    const syntheticBundle = await insertSealedBundle({
      configurationKey: 'synthetic-default-conversation-bundle',
      sourceReference: 'synthetic-rubric-source',
      rubricLabel: 'R21-06 Synthetic Rubric',
    });
    const realBundleByKey = await insertSealedBundle({
      configurationKey: `real-config-${randomSuffix()}`,
      sourceReference: 'real-primary-extraction',
      rubricLabel: 'R21-06 Real Rubric',
    });
    const realBundleByRubric = await insertSealedBundle({
      configurationKey: `real-config-${randomSuffix()}`,
      sourceReference: 'synthetic-derived-rubric',
      rubricLabel: 'R21-06 Mixed Rubric',
    });

    const byKey = await validateAiConfigurationBinding(
      dbClient.db,
      'conversation',
      syntheticBundle.configId,
    );
    expect(byKey).toEqual({ ok: true, synthetic: true });

    const byRubric = await validateAiConfigurationBinding(
      dbClient.db,
      'conversation',
      realBundleByRubric.configId,
    );
    expect(byRubric).toEqual({ ok: true, synthetic: true });

    const authoritativeReal = await validateAiConfigurationBinding(
      dbClient.db,
      'conversation',
      realBundleByKey.configId,
    );
    expect(authoritativeReal).toEqual({ ok: true, synthetic: false });

    // Session-creation policy still requires BOTH the mutable title prefix
    // and a sealed synthetic rubric source; title alone is insufficient.
    expect(
      isSyntheticFixture({
        unitTitle: '[SYNTHETIC] Fixture Conversation Unit',
        rubricSourceReference: 'real-primary-extraction',
        rubricApprovedAt: null,
      }),
    ).toBe(false);
    expect(
      isSyntheticFixture({
        unitTitle: 'Real Hospitality Conversation Unit',
        rubricSourceReference: 'synthetic-rubric-source',
        rubricApprovedAt: null,
      }),
    ).toBe(false);
    expect(
      isSyntheticFixture({
        unitTitle: '[SYNTHETIC] Fixture Conversation Unit',
        rubricSourceReference: 'synthetic-rubric-source',
        rubricApprovedAt: null,
      }),
    ).toBe(true);
    expect(realTitle.scenarioId).not.toBe(syntheticTitle.scenarioId);
  });
});
