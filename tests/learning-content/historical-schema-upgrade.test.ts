import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { checkActivityReadiness } from '../../src/features/learning-content/activity-config-service';
import {
  createQuestion,
  getQuestionAudioSummary,
  listQuestions,
  updateQuestion,
} from '../../src/features/learning-content/question-bank-service';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createProfile,
  databaseUrl,
  newSessionSlug,
} from '../database/helpers';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required');
}

const MIGRATIONS_DIR = resolve(import.meta.dir, '../../drizzle');
const LAST_PRE_B03_INDEX = 12;
const HISTORICAL_QUESTION_COUNT = 5;

let sql: SQL;
let client: DatabaseClient;
let historicalFolder: string;

/** Builds an isolated migrations folder that stops at migration 0012. */
function buildHistoricalMigrationsFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'iserve-pre-b03-'));
  mkdirSync(join(folder, 'meta'), { recursive: true });
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_DIR, 'meta', '_journal.json'), 'utf8'),
  ) as {
    version: string;
    dialect: string;
    entries: Array<{
      idx: number;
      version: string;
      when: number;
      tag: string;
      breakpoints: boolean;
    }>;
  };
  const entries = journal.entries.filter(
    (entry) => entry.idx <= LAST_PRE_B03_INDEX,
  );
  for (const entry of entries) {
    copyFileSync(
      join(MIGRATIONS_DIR, `${entry.tag}.sql`),
      join(folder, `${entry.tag}.sql`),
    );
  }
  writeFileSync(
    join(folder, 'meta', '_journal.json'),
    `${JSON.stringify({ ...journal, entries }, null, 2)}\n`,
  );
  return folder;
}

async function applyHistoricalSchema(): Promise<void> {
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  historicalFolder = buildHistoricalMigrationsFolder();
  await runMigrations(databaseUrl(), historicalFolder);
}

beforeAll(async () => {
  sql = new SQL(databaseUrl(), { max: 2 });
  client = createDatabaseClient(databaseUrl());
  await applyHistoricalSchema();
}, 30_000);

afterAll(async () => {
  await client.close();
  await sql.close();
  if (historicalFolder)
    rmSync(historicalFolder, { recursive: true, force: true });
});

describe('historical pre-B03 schema upgrade', () => {
  test('upgrades migration 0013+ without rewriting legacy rows or references', async () => {
    // 0012 is the last pre-B03 migration: no category/source-key columns yet.
    const preColumns: Array<{ column_name: string }> = await sql`
      SELECT column_name
        FROM information_schema.columns
       WHERE table_schema = 'app' AND table_name = 'activity_questions'
    `;
    const preColumnNames = preColumns.map((row) => row.column_name);
    expect(preColumnNames).not.toContain('question_type');
    expect(preColumnNames).not.toContain('source_key');
    const [preVersion] = await sql`
      SELECT count(*)::int AS applied FROM drizzle.__drizzle_migrations
    `;
    expect(preVersion.applied).toBe(13);

    const lecturer = await createProfile(sql, 'lecturer');
    const suffix = Date.now().toString(36);
    const unitSlug = `historical-unit-${suffix}`;
    const scenarioSlug = `historical-scenario-${suffix}`;

    const [unit] = await sql`
      INSERT INTO app.learning_units (slug) VALUES (${unitSlug}) RETURNING id
    `;
    const [unitVersion] = await sql`
      INSERT INTO app.learning_unit_versions
        (unit_id, version_no, title, summary, objectives, materials)
      VALUES (
        ${unit.id}, 1, '[SYNTHETIC] Historical unit',
        'Historical pre-B03 content',
        '[{"key":"u1","text":"Serve the guest."}]'::jsonb,
        '{"schemaVersion":1,"type":"doc","content":[]}'::jsonb
      )
      RETURNING id
    `;
    await sql`UPDATE app.learning_unit_versions SET sealed_at = now() WHERE id = ${unitVersion.id}`;
    await sql`UPDATE app.learning_units SET published_version_id = ${unitVersion.id} WHERE id = ${unit.id}`;

    const [scenario] = await sql`
      INSERT INTO app.scenarios (unit_id, slug) VALUES (${unit.id}, ${scenarioSlug})
      RETURNING id
    `;
    const [scenarioVersion] = await sql`
      INSERT INTO app.scenario_versions
        (scenario_id, version_no, title, objectives, context)
      VALUES (
        ${scenario.id}, 1, '[SYNTHETIC] Historical scenario',
        '[{"key":"s1","text":"Handle the historical order."}]'::jsonb,
        '{"schemaVersion":1,"roles":{"student":"waiter","guest":"historical guest"}}'::jsonb
      )
      RETURNING id
    `;
    await sql`UPDATE app.scenario_versions SET sealed_at = now() WHERE id = ${scenarioVersion.id}`;
    await sql`UPDATE app.scenarios SET published_version_id = ${scenarioVersion.id} WHERE id = ${scenario.id}`;

    const [rubric] = await sql`
      INSERT INTO app.rubric_versions
        (activity_type, rubric_key, version_no, label, source_reference)
      VALUES ('activity', ${`historical-rubric-${suffix}`}, 1, '[SYNTHETIC] Historical rubric', 'historical-fixture')
      RETURNING id
    `;
    await sql`UPDATE app.rubric_versions SET sealed_at = now() WHERE id = ${rubric.id}`;
    const [aiConfig] = await sql`
      INSERT INTO app.ai_configuration_versions
        (activity_type, configuration_key, version_no, rubric_version_id,
         capabilities, config_digest)
      VALUES (
        'activity', ${`historical-ai-${suffix}`}, 1, ${rubric.id},
        '{"speech_assessment":{"provider":"azure"}}'::jsonb, ${'c'.repeat(64)}
      )
      RETURNING id
    `;
    await sql`UPDATE app.ai_configuration_versions SET sealed_at = now() WHERE id = ${aiConfig.id}`;

    const [activity] = await sql`
      INSERT INTO app.activity_configurations (scenario_id, activity_type)
      VALUES (${scenario.id}, 'activity') RETURNING id
    `;
    const [configVersion] = await sql`
      INSERT INTO app.activity_configuration_versions
        (configuration_id, version_no, activity_type, ai_configuration_version_id)
      VALUES (${activity.id}, 1, 'activity', ${aiConfig.id})
      RETURNING id
    `;
    await sql`
      INSERT INTO app.spoken_activity_configurations
        (configuration_version_id, replay_limit, show_question_text)
      VALUES (${configVersion.id}, 2, true)
    `;
    const assetIds: string[] = [];
    for (let index = 1; index <= HISTORICAL_QUESTION_COUNT; index += 1) {
      const [asset] = await sql`
        INSERT INTO app.learning_assets
          (object_key, kind, content_type, byte_size, sha256, state,
           verified_at, source_digest, ai_configuration_version_id,
           generation_metadata, reviewed_at, reviewed_by, created_by)
        VALUES (
          ${`historical/audio-${suffix}-${index}.wav`},
          'activity_question_audio', 'audio/wav', 640, ${'a'.repeat(64)},
          'ready', now(), ${'b'.repeat(64)}, ${aiConfig.id},
          '{"provider":"synthetic"}'::jsonb, now(),
          ${lecturer.profileId}, ${lecturer.profileId}
        )
        RETURNING id
      `;
      assetIds.push(asset.id);
    }

    const questionKeys: string[] = [];
    for (
      let position = 1;
      position <= HISTORICAL_QUESTION_COUNT;
      position += 1
    ) {
      const [question] = await sql`
        INSERT INTO app.activity_questions
          (configuration_version_id, question_text, reference_answer,
           expected_points, eligible, position, audio_asset_id)
        VALUES (
          ${configVersion.id},
          ${`Historical question ${position}?`},
          ${`Historical reference answer ${position}.`},
          ${['historical point']}::jsonb, true, ${position},
          ${position <= assetIds.length ? assetIds[position - 1] : null}
        )
        RETURNING question_key
      `;
      questionKeys.push(question.question_key);
    }

    // The seal trigger requires five eligible questions with reviewed audio, so
    // the historical version is sealed only after its row inventory exists.
    await sql`
      UPDATE app.activity_configuration_versions
         SET sealed_at = now() WHERE id = ${configVersion.id}
    `;
    await sql`
      UPDATE app.activity_configurations
         SET published_version_id = ${configVersion.id}, enabled = true
       WHERE id = ${activity.id}
    `;

    // A practice session and its exactly-one activity subtype are inserted in
    // one transaction; the historical schema trigger validates the pair.
    const session = await sql.begin(async (tx) => {
      const [created] = await tx`
        INSERT INTO app.practice_sessions
          (student_id, slug, unit_version_id, scenario_version_id,
           activity_configuration_version_id, activity_type,
           ai_configuration_version_id, creation_key, synthetic)
        VALUES (
          ${lecturer.profileId}, ${newSessionSlug()},
          ${unitVersion.id}, ${scenarioVersion.id}, ${configVersion.id},
          'activity', ${aiConfig.id}, ${`historical-session-${suffix}`}, true
        )
        RETURNING id
      `;
      await tx`
        INSERT INTO app.activity_sessions
          (session_id, configuration_version_id, selection_completed_at)
        VALUES (${created.id}, ${configVersion.id}, now())
      `;
      return created;
    });
    const sessionQuestionRows: string[] = [];
    for (
      let position = 1;
      position <= HISTORICAL_QUESTION_COUNT;
      position += 1
    ) {
      const [question] = await sql`
        SELECT id FROM app.activity_questions
         WHERE configuration_version_id = ${configVersion.id}
           AND position = ${position}
      `;
      const [slot] = await sql`
        INSERT INTO app.activity_session_questions
          (session_id, configuration_version_id, question_id, position,
           played_count)
        VALUES (${session.id}, ${configVersion.id}, ${question.id}, ${position}, 0)
        RETURNING id
      `;
      sessionQuestionRows.push(slot.id);
    }

    // Record the pre-upgrade state for the comparison after the upgrade.
    const beforeQuestions = await sql`
      SELECT question_key, question_text, reference_answer, expected_points,
             eligible, position, audio_asset_id
        FROM app.activity_questions
       WHERE configuration_version_id = ${configVersion.id}
       ORDER BY position
    `;

    // Apply 0013 and 0014 (and any later migration) on the live schema.
    await runMigrations(databaseUrl());
    await runMigrations(databaseUrl());

    const postColumns: Array<{ column_name: string }> = await sql`
      SELECT column_name
        FROM information_schema.columns
       WHERE table_schema = 'app' AND table_name = 'activity_questions'
    `;
    const postColumnNames = postColumns.map((row) => row.column_name);
    expect(postColumnNames).toContain('question_type');
    expect(postColumnNames).toContain('source_key');
    const [postVersion] = await sql`
      SELECT count(*)::int AS applied FROM drizzle.__drizzle_migrations
    `;
    expect(postVersion.applied).toBeGreaterThan(13);

    const afterQuestions = await sql`
      SELECT question_key, question_text, reference_answer, expected_points,
             eligible, position, audio_asset_id, question_type, source_key
        FROM app.activity_questions
       WHERE configuration_version_id = ${configVersion.id}
       ORDER BY position
    `;
    expect(afterQuestions).toHaveLength(HISTORICAL_QUESTION_COUNT);
    for (const [index, row] of afterQuestions.entries()) {
      expect(row.question_key).toBe(beforeQuestions[index].question_key);
      expect(row.question_text).toBe(beforeQuestions[index].question_text);
      expect(row.reference_answer).toBe(
        beforeQuestions[index].reference_answer,
      );
      expect(row.expected_points).toEqual(
        beforeQuestions[index].expected_points,
      );
      expect(row.position).toBe(beforeQuestions[index].position);
      expect(row.audio_asset_id).toBe(beforeQuestions[index].audio_asset_id);
      // Legacy metadata is preserved as NULL, never guessed.
      expect(row.question_type).toBeNull();
      expect(row.source_key).toBeNull();
    }

    // Sealed version, published pointers and historical session refs survive.
    const [published] = await sql`
      SELECT ac.published_version_id, ac.enabled, acv.sealed_at
        FROM app.activity_configurations ac
        JOIN app.activity_configuration_versions acv
          ON acv.id = ac.published_version_id
       WHERE ac.id = ${activity.id}
    `;
    expect(published.published_version_id).toBe(configVersion.id);
    expect(published.enabled).toBe(true);
    expect(published.sealed_at).not.toBeNull();
    const sessionRefs = await sql`
      SELECT asq.position, aq.question_text
        FROM app.activity_session_questions asq
        JOIN app.activity_questions aq ON aq.id = asq.question_id
       WHERE asq.session_id = ${session.id}
       ORDER BY asq.position
    `;
    expect(sessionRefs).toHaveLength(HISTORICAL_QUESTION_COUNT);
    expect(sessionRefs[0].question_text).toBe('Historical question 1?');
    expect(sessionQuestionRows).toHaveLength(HISTORICAL_QUESTION_COUNT);
    const [audioRefs] = await sql`
      SELECT count(*)::int AS attached
        FROM app.activity_questions
       WHERE configuration_version_id = ${configVersion.id}
         AND audio_asset_id IS NOT NULL
    `;
    expect(audioRefs.attached).toBe(HISTORICAL_QUESTION_COUNT);

    // The durable bank mode defaults to legacy and readiness keeps the gate.
    const [spoken] = await sql`
      SELECT question_bank_mode
        FROM app.spoken_activity_configurations
       WHERE configuration_version_id = ${configVersion.id}
    `;
    expect(spoken.question_bank_mode).toBe('legacy');
    const readiness = await checkActivityReadiness(
      client.db,
      unitSlug,
      scenarioSlug,
      'activity',
    );
    expect(readiness.ok).toBe(true);
    if (!readiness.ok) return;
    expect(readiness.readiness.activities[0]?.questionBankMode).toBe('legacy');
    expect(readiness.readiness.issues.map((issue) => issue.code)).not.toContain(
      'INSUFFICIENT_CATEGORY_AUDIO',
    );

    // Normal post-upgrade operation: edit forks a draft that inherits the mode.
    const listed = await listQuestions(
      client.db,
      unitSlug,
      scenarioSlug,
      new URLSearchParams(),
    );
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    const target = listed.page.items[0];
    const edited = await updateQuestion(
      client.db,
      unitSlug,
      scenarioSlug,
      target.questionKey,
      listed.etag,
      {
        questionText: 'Updated historical question?',
        questionType: null,
        sourceKey: null,
        referenceAnswer: target.referenceAnswer,
        expectedPoints: target.expectedPoints,
        eligible: true,
        position: target.position,
        audioAssetId: target.audioAssetId,
      },
    );
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const [draft] = await sql`
      SELECT acv.id
        FROM app.activity_configuration_versions acv
        JOIN app.activity_configurations ac ON ac.id = acv.configuration_id
       WHERE ac.id = ${activity.id} AND acv.sealed_at IS NULL
       LIMIT 1
    `;
    expect(draft).toBeTruthy();
    const [draftMode] = await sql`
      SELECT question_bank_mode
        FROM app.spoken_activity_configurations
       WHERE configuration_version_id = ${draft.id}
    `;
    expect(draftMode.question_bank_mode).toBe('legacy');

    // Constraints are active on the mutable draft: source-key uniqueness and
    // the category domain both reject invalid writes.
    const draftQuestions = await sql`
      SELECT id, question_key
        FROM app.activity_questions
       WHERE configuration_version_id = ${draft.id}
       ORDER BY position
    `;
    await sql`
      UPDATE app.activity_questions SET source_key = 'HIST-01'
       WHERE id = ${draftQuestions[0].id}
    `;
    let duplicateRejected = false;
    try {
      await sql`
        UPDATE app.activity_questions SET source_key = 'HIST-01'
         WHERE id = ${draftQuestions[1].id}
      `;
    } catch {
      duplicateRejected = true;
    }
    expect(duplicateRejected).toBe(true);
    let badCategoryRejected = false;
    try {
      await sql`
        UPDATE app.activity_questions SET question_type = 'essay'
         WHERE id = ${draftQuestions[0].id}
      `;
    } catch {
      badCategoryRejected = true;
    }
    expect(badCategoryRejected).toBe(true);
    const refreshedDraft = await listQuestions(
      client.db,
      unitSlug,
      scenarioSlug,
      new URLSearchParams(),
    );
    expect(refreshedDraft.ok).toBe(true);
    if (!refreshedDraft.ok) return;
    const sealedStill = await sql`
      SELECT question_text, question_type, source_key
        FROM app.activity_questions
       WHERE configuration_version_id = ${configVersion.id} AND position = 1
    `;
    expect(sealedStill[0].question_text).toBe('Historical question 1?');

    // A categorized write upgrades the draft bank; it cannot downgrade later.
    const categorized = await createQuestion(
      client.db,
      unitSlug,
      scenarioSlug,
      refreshedDraft.etag,
      {
        questionText: 'A newly categorized question?',
        questionType: 'case_study',
        sourceKey: 'HIST-99',
        referenceAnswer: 'Reference.',
        expectedPoints: ['point'],
        eligible: false,
        position: 6,
        audioAssetId: null,
      },
    );
    expect(categorized.ok).toBe(true);
    const [draftModeAfter] = await sql`
      SELECT question_bank_mode
        FROM app.spoken_activity_configurations
       WHERE configuration_version_id = ${draft.id}
    `;
    expect(draftModeAfter.question_bank_mode).toBe('categorized');
    await sql`
      DELETE FROM app.activity_questions
       WHERE configuration_version_id = ${draft.id}
    `;
    const [draftModeFinal] = await sql`
      SELECT question_bank_mode
        FROM app.spoken_activity_configurations
       WHERE configuration_version_id = ${draft.id}
    `;
    expect(draftModeFinal.question_bank_mode).toBe('categorized');

    // Audio summary still reads the upgraded bank through normal operations.
    const summary = await getQuestionAudioSummary(
      client.db,
      unitSlug,
      scenarioSlug,
    );
    expect(summary.ok).toBe(true);
  }, 60_000);
});
