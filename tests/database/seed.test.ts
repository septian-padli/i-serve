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
import { resolveSyntheticProvenance } from '../../src/features/conversation/synthetic-provenance';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { UNIT_FIVE } from '../../scripts/database/fixtures/unit-05-handling-complaint';
import { UNIT_TWO } from '../../scripts/database/fixtures/unit-02-taking-order';
import {
  seedDevelopmentContent,
  type SeedReport,
} from '../../scripts/database/seed';
import { createSql, databaseUrl, resetAndMigrate } from './helpers';

let sql: SQL;
let client: DatabaseClient;
let report: SeedReport;

const QUESTION_TYPES = [
  'true_false',
  'short_answer',
  'sentence_completion',
  'case_study',
] as const;

const banks = [...UNIT_TWO.scenarios, ...UNIT_FIVE.scenarios].flatMap(
  (scenario) => scenario.activity?.questions ?? [],
);

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
  client = createDatabaseClient(databaseUrl());
  report = await seedDevelopmentContent(client.db);
});

afterAll(async () => {
  await client.close();
  await sql.close();
});

describe('development content seed', () => {
  test('publishes two units, four scenarios and every playable activity', () => {
    expect(report.seededUnits).toEqual([
      'menu-talk-and-order-taking',
      'handling-complaint',
    ]);
    expect(report.existingUnits).toEqual([]);
    expect(report.scenarios).toBe(4);
    // Only Conversation can be published without approved academic policy or
    // TTS audio; the four Vocab Focus pools and four Catch the Point question
    // banks remain authored drafts.
    expect(report.publishedActivities).toBe(4);
    expect(report.draftActivities).toBe(8);
  });

  test('serves contract-valid published units to the student catalog', async () => {
    const page = await listPublishedUnits(client.db, new URLSearchParams());
    expect(page.ok).toBe(true);
    if (!page.ok) return;

    expect(publicUnitPageSchema.safeParse(page.page).success).toBe(true);
    expect(page.page.items).toHaveLength(2);
    expect(page.page.items.map((item) => item.slug).sort()).toEqual([
      'handling-complaint',
      'menu-talk-and-order-taking',
    ]);

    const unit = await getPublishedUnit(client.db, 'handling-complaint');
    expect(unit.ok).toBe(true);
    if (!unit.ok) return;
    expect(unitPublicSchema.safeParse(unit.unit).success).toBe(true);
    expect(unit.unit.title.startsWith('[SYNTHETIC] ')).toBe(true);
    expect(unit.unit.objectives.length).toBeGreaterThanOrEqual(5);
    expect(unit.unit.materials.content.length).toBeGreaterThan(0);
  });

  test('projects private scenario facts away from published context', async () => {
    const fixture = UNIT_TWO.scenarios[0];
    const scenario = await getPublishedScenario(
      client.db,
      'menu-talk-and-order-taking',
      fixture.slug,
    );
    expect(scenario.ok).toBe(true);
    if (!scenario.ok) return;

    expect(scenarioPublicSchema.safeParse(scenario.scenario).success).toBe(
      true,
    );
    // Only the authored public context survives; the seeded facts array (guest
    // dietary requirements, kitchen verification results, prices) does not.
    expect(scenario.scenario.context).toEqual({
      setting: fixture.context.setting,
      studentRole: fixture.context.studentRole,
      brief: fixture.context.brief,
    });
    expect(fixture.context.facts.length).toBeGreaterThan(0);

    const [row] = await sql`
      SELECT jsonb_array_length(context -> 'facts') AS facts
        FROM app.scenario_versions sv
        JOIN app.scenarios s ON s.id = sv.scenario_id
       WHERE s.slug = ${fixture.slug}
       LIMIT 1
    `;
    expect(row.facts).toBe(fixture.context.facts.length);

    expect(scenario.scenario.activities).toEqual([
      { activityType: 'conversation', available: true },
      { activityType: 'activity', available: false },
      { activityType: 'vocab_focus', available: false },
    ]);
  });

  test('seeds every question bank as an unsealed draft without audio', async () => {
    const rows = await sql`
      SELECT s.slug,
             acv.sealed_at,
             ac.enabled,
             ac.published_version_id,
             count(q.id)::int AS questions,
             count(q.audio_asset_id)::int AS with_audio,
             count(*) FILTER (WHERE q.eligible)::int AS eligible
        FROM app.activity_configurations ac
        JOIN app.activity_configuration_versions acv
          ON acv.configuration_id = ac.id
        JOIN app.scenarios s ON s.id = ac.scenario_id
        LEFT JOIN app.activity_questions q
          ON q.configuration_version_id = acv.id
       WHERE ac.activity_type = 'activity'
       GROUP BY s.slug, acv.sealed_at, ac.enabled, ac.published_version_id
       ORDER BY s.slug
    `;

    const expected = [
      ['disappointing-anniversary-dinner', 20],
      ['wrong-order-tight-schedule', 20],
      ['guest-allergy-order-changes', 20],
      ['indecisive-guest-dietary-requirements', 20],
    ].sort(([a], [b]) => (a < b ? -1 : 1));

    expect(
      rows.map((row: { slug: string; questions: number }) => [
        row.slug,
        row.questions,
      ]),
    ).toEqual(expected);

    for (const row of rows) {
      expect(row.sealed_at).toBeNull();
      expect(row.enabled).toBe(false);
      expect(row.published_version_id).toBeNull();
      expect(row.with_audio).toBe(0);
      expect(row.eligible).toBe(20);
    }

    const [{ total }] = await sql`
      SELECT count(*)::int AS total FROM app.activity_questions
    `;
    expect(total).toBe(banks.length);
    expect(total).toBe(80);
  });

  test('persists the academic category and source key of every question', async () => {
    const rows = await sql`
      SELECT s.slug,
             count(*)::int AS questions,
             count(*) FILTER (WHERE q.question_type = 'true_false')::int AS true_false,
             count(*) FILTER (WHERE q.question_type = 'short_answer')::int AS short_answer,
             count(*) FILTER (WHERE q.question_type = 'sentence_completion')::int AS sentence_completion,
             count(*) FILTER (WHERE q.question_type = 'case_study')::int AS case_study,
             count(*) FILTER (WHERE q.source_key IS NULL)::int AS without_source,
             count(DISTINCT q.source_key)::int AS distinct_sources
        FROM app.activity_configurations ac
        JOIN app.activity_configuration_versions acv
          ON acv.configuration_id = ac.id
        JOIN app.scenarios s ON s.id = ac.scenario_id
        LEFT JOIN app.activity_questions q
          ON q.configuration_version_id = acv.id
       WHERE ac.activity_type = 'activity'
       GROUP BY s.slug
       ORDER BY s.slug
    `;

    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row.questions).toBe(20);
      expect(row.true_false).toBe(5);
      expect(row.short_answer).toBe(5);
      expect(row.sentence_completion).toBe(5);
      expect(row.case_study).toBe(5);
      expect(row.without_source).toBe(0);
      expect(row.distinct_sources).toBe(20);
    }

    // Persisted metadata matches the fixture inventory one-for-one.
    const persisted = await sql`
      SELECT q.source_key, q.question_type
        FROM app.activity_questions q
       ORDER BY q.source_key
    `;
    const fixtureByKey = new Map(
      banks.map((question) => [question.sourceKey, question.questionType]),
    );
    expect(persisted).toHaveLength(80);
    for (const row of persisted) {
      expect(fixtureByKey.get(row.source_key)).toBe(row.question_type);
    }
  });

  test('persists one vocabulary reference row per scenario reference', async () => {
    const rows = await sql`
      SELECT s.slug, count(vr.id)::int AS references
        FROM app.vocab_configurations vc
        JOIN app.activity_configuration_versions acv
          ON acv.id = vc.configuration_version_id
        JOIN app.activity_configurations ac
          ON ac.id = acv.configuration_id
        JOIN app.scenarios s ON s.id = ac.scenario_id
        LEFT JOIN app.vocab_references vr
          ON vr.configuration_version_id = acv.id
       GROUP BY s.slug
       ORDER BY s.slug
    `;

    expect(rows).toEqual([
      { slug: 'disappointing-anniversary-dinner', references: 35 },
      { slug: 'guest-allergy-order-changes', references: 20 },
      { slug: 'indecisive-guest-dietary-requirements', references: 20 },
      { slug: 'wrong-order-tight-schedule', references: 35 },
    ]);
  });

  test('carries source-faithful question metadata in the fixtures', () => {
    expect(banks).toHaveLength(80);
    for (const scenario of [...UNIT_TWO.scenarios, ...UNIT_FIVE.scenarios]) {
      // Suggested level and duration stay difficulty metadata in the fixture;
      // neither becomes a CEFR classification nor a runtime limit.
      expect(scenario.sourceMetadata?.suggestedLevel).toBeTruthy();
      expect(scenario.sourceMetadata?.suggestedDuration).toBeTruthy();

      const questions = scenario.activity?.questions ?? [];
      expect(questions).toHaveLength(20);
      for (const type of QUESTION_TYPES) {
        const items = questions.filter(
          (question) => question.questionType === type,
        );
        expect(items).toHaveLength(5);
        for (const item of items) {
          expect(item.maxPoints).toBe(type === 'case_study' ? 2 : 1);
        }
      }
    }

    const sourceKeys = banks.map((question) => question.sourceKey);
    expect(new Set(sourceKeys).size).toBe(sourceKeys.length);
    expect(sourceKeys.every((key) => /^U[25]-C[12]-\d{2}$/.test(key))).toBe(
      true,
    );

    // Case studies are scored on two independent criteria; every other item
    // keeps exactly one essential point.
    for (const question of banks) {
      expect(question.expectedPoints).toHaveLength(
        question.questionType === 'case_study' ? 2 : 1,
      );
      expect(question.referenceAnswer).not.toBeNull();
    }
  });

  test('keeps the academic source inventory complete', () => {
    const unitTwoVocabulary = UNIT_TWO.scenarios[0].vocabFocus!.references;
    const unitFiveVocabulary = UNIT_FIVE.scenarios[0].vocabFocus!.references;

    expect(unitTwoVocabulary).toHaveLength(20);
    expect(unitFiveVocabulary).toHaveLength(35);
    // Unit 2 supplies no Indonesian meanings, so none may be invented.
    expect(UNIT_TWO.scenarios[1].vocabFocus!.references).toEqual(
      unitTwoVocabulary,
    );
    expect(UNIT_FIVE.scenarios[1].vocabFocus!.references).toEqual(
      unitFiveVocabulary,
    );
    expect(unitTwoVocabulary.length + unitFiveVocabulary.length).toBe(55);

    // Every scenario keeps its own canonical copy of the unit pool.
    expect(
      UNIT_TWO.scenarios.reduce(
        (total, scenario) => total + scenario.vocabFocus!.references.length,
        0,
      ) +
        UNIT_FIVE.scenarios.reduce(
          (total, scenario) => total + scenario.vocabFocus!.references.length,
          0,
        ),
    ).toBe(110);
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

    const spokenRows = await sql`
      SELECT question_bank_mode, replay_limit, show_question_text,
             max_answer_duration_ms, max_answer_submissions
        FROM app.spoken_activity_configurations
    `;
    expect(spokenRows).toHaveLength(4);
    for (const spoken of spokenRows) {
      expect(spoken.question_bank_mode).toBe('categorized');
      expect(spoken.replay_limit).toBeNull();
      expect(spoken.show_question_text).toBeNull();
      expect(spoken.max_answer_duration_ms).toBeNull();
      expect(spoken.max_answer_submissions).toBeNull();
    }

    // The suggested scenario durations never become enforced limits.
    const [conversation] = await sql`
      SELECT inactivity_limit_ms, max_duration_ms
        FROM app.conversation_configurations
       LIMIT 1
    `;
    expect(conversation).toEqual({
      inactivity_limit_ms: null,
      max_duration_ms: null,
    });
  });

  test('creates no fabricated audio, sessions or accounts', async () => {
    const [row] = await sql`
      SELECT
        (SELECT count(*)::int FROM app.learning_assets) AS assets,
        (SELECT count(*)::int FROM app.practice_sessions) AS sessions,
        (SELECT count(*)::int FROM app.user_profiles) AS profiles
    `;
    expect(row).toEqual({ assets: 0, sessions: 0, profiles: 0 });
  });

  test('admits sessions only through registered server-owned synthetic provenance', async () => {
    const [seeded] = await sql`
      SELECT lu.published_version_id AS unit_version_id,
             s.published_version_id AS scenario_version_id,
             ac.published_version_id AS configuration_version_id,
             acv.ai_configuration_version_id,
             a.rubric_version_id
        FROM app.learning_units lu
        JOIN app.scenarios s ON s.unit_id = lu.id
        JOIN app.activity_configurations ac
          ON ac.scenario_id = s.id AND ac.activity_type = 'conversation'
        JOIN app.activity_configuration_versions acv
          ON acv.id = ac.published_version_id
        JOIN app.ai_configuration_versions a ON a.id = acv.ai_configuration_version_id
       WHERE lu.slug = 'handling-complaint'
       LIMIT 1
    `;
    const provenance = await resolveSyntheticProvenance(client.db, {
      activityType: 'conversation',
      unitVersionId: seeded.unit_version_id,
      scenarioVersionId: seeded.scenario_version_id,
      configurationVersionId: seeded.configuration_version_id,
      aiConfigurationVersionId: seeded.ai_configuration_version_id,
      rubricVersionId: seeded.rubric_version_id,
    });
    const gate = assertConversationCreationAllowed({
      provenance,
      rubricApprovedAt: null,
    });
    expect(gate).toEqual({
      ok: true,
      synthetic: true,
      provenanceStatus: 'authorized',
    });
  });

  test('keeps Unit and Scenario versions sealed and untouched by a rerun', async () => {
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
