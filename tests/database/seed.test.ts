import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import {
  publicUnitPageSchema,
  scenarioPublicSchema,
  unitPublicSchema,
} from '../../src/contracts/dto';
import {
  getPublishedScenario,
  getPublishedUnit,
  listPublishedUnits,
} from '../../src/features/learning-content/student-catalog';
import { assertConversationCreationAllowed } from '../../src/features/conversation/policy-gate';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import {
  seedDevelopmentContent,
  type SeedReport,
} from '../../scripts/database/seed';
import { createSql, databaseUrl, resetAndMigrate } from './helpers';

let sql: SQL;
let client: ReturnType<typeof createDatabaseClient>;
let report: SeedReport;

const createClient = (): ReturnType<typeof createDatabaseClient> =>
  createDatabaseClient(databaseUrl());

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
  client = createClient();
  report = await seedDevelopmentContent(client.db);
});

afterAll(async () => {
  await client.close();
  await sql.close();
});

describe('development content seed', () => {
  test('publishes two units, four scenarios and every playable activity', () => {
    expect(report.seededUnits).toEqual([
      'telephone-courtesy-and-reservations',
      'menu-talk-and-order-taking',
    ]);
    expect(report.existingUnits).toEqual([]);
    expect(report.scenarios).toBe(4);
    // Only Conversation can be published without approved academic policy or
    // TTS audio; the two Vocab Focus pools and two AI Activity question banks
    // remain authored drafts.
    expect(report.publishedActivities).toBe(4);
    expect(report.draftActivities).toBe(4);
  });

  test('serves contract-valid published units to the student catalog', async () => {
    const page = await listPublishedUnits(client.db, new URLSearchParams());
    expect(page.ok).toBe(true);
    if (!page.ok) return;

    expect(publicUnitPageSchema.safeParse(page.page).success).toBe(true);
    expect(page.page.items).toHaveLength(2);
    expect(page.page.items.map((item) => item.slug).sort()).toEqual([
      'menu-talk-and-order-taking',
      'telephone-courtesy-and-reservations',
    ]);

    const unit = await getPublishedUnit(
      client.db,
      'telephone-courtesy-and-reservations',
    );
    expect(unit.ok).toBe(true);
    if (!unit.ok) return;
    expect(unitPublicSchema.safeParse(unit.unit).success).toBe(true);
    expect(unit.unit.title.startsWith('[SYNTHETIC] ')).toBe(true);
    expect(unit.unit.objectives.length).toBeGreaterThanOrEqual(3);
    expect(unit.unit.materials.content.length).toBeGreaterThan(0);
  });

  test('projects private scenario facts away from published context', async () => {
    const scenario = await getPublishedScenario(
      client.db,
      'menu-talk-and-order-taking',
      'presenting-the-daily-specials',
    );
    expect(scenario.ok).toBe(true);
    if (!scenario.ok) return;

    expect(scenarioPublicSchema.safeParse(scenario.scenario).success).toBe(
      true,
    );
    expect(scenario.scenario.context).toEqual({
      setting: 'Hotel fine-dining restaurant',
      studentRole: 'Waiter',
      brief:
        "Present the specials clearly, answer the guest's dietary questions, and recommend a pairing.",
    });
    expect(scenario.scenario.activities).toEqual([
      { activityType: 'conversation', available: true },
      { activityType: 'activity', available: false },
      { activityType: 'vocab_focus', available: false },
    ]);
  });

  test('seeds AI Activity as an unsealed draft with a real question bank', async () => {
    const [draft] = await sql`
      SELECT acv.sealed_at, ac.enabled, ac.published_version_id,
             count(q.id)::int AS questions,
             count(q.audio_asset_id)::int AS with_audio
        FROM app.activity_configurations ac
        JOIN app.activity_configuration_versions acv
          ON acv.configuration_id = ac.id
        JOIN app.scenarios s ON s.id = ac.scenario_id
        LEFT JOIN app.activity_questions q
          ON q.configuration_version_id = acv.id
       WHERE ac.activity_type = 'activity'
         AND s.slug = 'taking-a-dinner-order'
       GROUP BY acv.sealed_at, ac.enabled, ac.published_version_id
    `;

    expect(draft).toBeDefined();
    expect(draft.sealed_at).toBeNull();
    expect(draft.enabled).toBe(false);
    expect(draft.published_version_id).toBeNull();
    expect(draft.questions).toBe(6);
    expect(draft.with_audio).toBe(0);
  });

  test('keeps every open academic parameter NULL instead of inventing values', async () => {
    const [vocab] = await sql`
      SELECT item_count, minimum_score, max_academic_attempts,
             selection_policy, progression_policy,
             reference_audio_enabled, reference_audio_replay_limit
        FROM app.vocab_configurations
       LIMIT 1
    `;
    expect(vocab).toEqual({
      item_count: null,
      minimum_score: null,
      max_academic_attempts: null,
      selection_policy: null,
      progression_policy: null,
      reference_audio_enabled: null,
      reference_audio_replay_limit: null,
    });
  });

  test('admits sessions only through the labeled synthetic fixture gate', async () => {
    const [seeded] = await sql`
      SELECT u.title, r.source_reference
        FROM app.learning_units lu
        JOIN app.learning_unit_versions u ON u.id = lu.published_version_id
        JOIN app.ai_configuration_versions a
          ON a.activity_type = 'conversation' AND a.sealed_at IS NOT NULL
        JOIN app.rubric_versions r ON r.id = a.rubric_version_id
       WHERE lu.slug = 'telephone-courtesy-and-reservations'
       LIMIT 1
    `;

    const gate = assertConversationCreationAllowed({
      unitTitle: seeded.title,
      rubricSourceReference: seeded.source_reference,
      rubricApprovedAt: null,
    });
    expect(gate).toEqual({ ok: true, synthetic: true });
  });

  test('is idempotent by unit slug', async () => {
    const before = await sql`
      SELECT
        (SELECT count(*)::int FROM app.learning_units) AS units,
        (SELECT count(*)::int FROM app.scenarios) AS scenarios,
        (SELECT count(*)::int FROM app.activity_configuration_versions) AS versions
    `;

    const rerun = await seedDevelopmentContent(client.db);
    expect(rerun.seededUnits).toEqual([]);
    expect(rerun.existingUnits).toHaveLength(2);
    expect(rerun.publishedActivities).toBe(0);
    expect(rerun.draftActivities).toBe(0);

    const after = await sql`
      SELECT
        (SELECT count(*)::int FROM app.learning_units) AS units,
        (SELECT count(*)::int FROM app.scenarios) AS scenarios,
        (SELECT count(*)::int FROM app.activity_configuration_versions) AS versions
    `;
    expect(after).toEqual(before);
  });
});
