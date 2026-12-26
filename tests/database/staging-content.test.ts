import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { SQL } from 'bun';
import {
  getPublishedScenario,
  getPublishedUnit,
  listPublishedUnits,
} from '../../src/features/learning-content/student-catalog';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { SEED_UNITS } from '../../scripts/database/seed-content';
import { seedStagingAudio } from '../../scripts/database/seed-staging-audio';
import { VOCAB_AUDIO } from '../../scripts/database/staging-audio-fixtures';
import { loadVocabPool } from '../../src/features/learning-content/vocab-eligibility';
import { selectVocabReferences } from '../../src/features/vocab-focus/vocab-selection';
import { selectCategorizedQuestionPackage } from '../../src/features/activity/question-selection';
import { loadQuestionPool } from '../../src/features/learning-content/question-eligibility';
import { userProfiles, users } from '../../src/infrastructure/database/schema';
import type { AssetStoragePort } from '../../src/infrastructure/storage/asset-storage';
import {
  STAGING_QA_OPEN_POLICY_IDS,
  STAGING_QA_UNIT_SLUGS,
  StagingQaContentConflictError,
  assertNoStagingFabricatedHistory,
  evaluateStagingQaContentReadiness,
  previewStagingQaContentInitialization,
  seedStagingQaContent,
  snapshotStagingQaHistory,
  type StagingQaContentReadiness,
  type StagingQaInitializationReport,
} from '../../scripts/database/staging-content';
import {
  createSql,
  databaseUrl,
  randomSuffix,
  resetAndMigrate,
} from './helpers';

let sql: SQL;
let client: DatabaseClient;
let report: StagingQaInitializationReport;
let readiness: StagingQaContentReadiness;

const scenarioSpecs = SEED_UNITS.flatMap((unit) => unit.scenarios);
const scenarioBySlug = new Map(
  scenarioSpecs.map((scenario) => [scenario.slug, scenario]),
);

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
  client = createDatabaseClient(databaseUrl());
});

afterAll(async () => {
  await client.close();
  await sql.close();
});

describe('staging internal-QA content initialization', () => {
  test('refuses a partial existing Unit with a clear recovery instead of overwriting', async () => {
    const partialSlug = STAGING_QA_UNIT_SLUGS[0];
    await sql`
      INSERT INTO app.learning_units (slug) VALUES (${partialSlug})
    `;
    try {
      const preview = await previewStagingQaContentInitialization(client.db);
      expect(preview.mode).toBe('preview');
      expect(preview.ok).toBe(false);
      expect(preview.conflicts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            unitSlug: partialSlug,
            code: 'UNIT_NOT_PUBLISHED',
            recovery: expect.stringContaining('never overwrites'),
          }),
        ]),
      );
      expect(preview.units).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            unitSlug: partialSlug,
            action: 'conflict',
          }),
        ]),
      );
      expect(preview.historyBefore).toEqual(preview.historyAfter);

      let thrown: unknown;
      try {
        await seedStagingQaContent(client.db);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(StagingQaContentConflictError);
      const conflict = thrown as StagingQaContentConflictError;
      expect(conflict.code).toBe('STAGING_QA_CONTENT_CONFLICT');
      expect(conflict.conflicts[0]?.code).toBe('UNIT_NOT_PUBLISHED');
      expect(conflict.recovery).toContain('transaction rolled back');

      // Conflict preflight runs before any writes: the other Unit is not
      // partially seeded around the conflicting one.
      const rows = await sql`
        SELECT slug FROM app.learning_units ORDER BY slug
      `;
      expect(rows.map((row: { slug: string }) => row.slug)).toEqual([
        partialSlug,
      ]);
    } finally {
      await sql`
        DELETE FROM app.learning_units WHERE slug = ${partialSlug}
      `;
    }
  });

  test('initializes the two authoritative Units without audio or fabricated history', async () => {
    const baseline = await snapshotStagingQaHistory(client.db);
    expect(Object.values(baseline).every((count) => count === 0)).toBe(true);

    report = await seedStagingQaContent(client.db);
    readiness = await evaluateStagingQaContentReadiness(client.db);

    expect(report.mode).toBe('execute');
    expect(report.ok).toBe(true);
    expect(report.seededUnits).toEqual([...STAGING_QA_UNIT_SLUGS]);
    expect(report.existingUnits).toEqual([]);
    expect(report.scenarios).toBe(4);
    expect(report.publishedActivities).toBe(4);
    expect(report.draftActivities).toBe(8);
    expect(report.historyBefore).toEqual(baseline);
    expect(report.historyAfter).toEqual(baseline);
    expect(report.units).toEqual(
      STAGING_QA_UNIT_SLUGS.map((unitSlug) => ({
        unitSlug,
        action: 'create',
        conflicts: [],
      })),
    );
    expect(report.conflicts).toEqual([]);
    expect(report.readiness).toEqual(readiness);

    expect(readiness.ready).toBe(true);
    expect(readiness.qaRunnable).toBe(true);
    expect(readiness.participantReady).toBe(false);
    expect(readiness.errors).toEqual([]);
    expect(readiness.history).toEqual(baseline);
    expect(
      readiness.openPolicyDecisions.map((decision) => decision.id),
    ).toEqual([...STAGING_QA_OPEN_POLICY_IDS]);

    expect(readiness.catalog.listOk).toBe(true);
    expect(readiness.catalog.discoverableUnitSlugs).toEqual(
      [...STAGING_QA_UNIT_SLUGS].sort(),
    );
    expect(readiness.catalog.retrievableUnitSlugs).toEqual(
      [...STAGING_QA_UNIT_SLUGS].sort(),
    );
    expect(readiness.catalog.retrievableScenarioKeys).toHaveLength(4);

    expect(readiness.inventory).toMatchObject({
      units: 2,
      scenarios: 4,
      activities: 12,
      publishedConversations: 4,
      draftCatchThePointBanks: 4,
      draftVocabFocusPools: 4,
      totalQuestions: 80,
      totalVocabReferences: 166,
    });
    expect(readiness.inventory.expected).toMatchObject({
      units: 2,
      scenarios: 4,
      activities: 12,
      questionsPerScenario: 20,
      questionsPerUnit: 40,
      totalQuestions: 80,
      totalVocabReferences: 166,
    });
    expect(readiness.inventory.byUnit['menu-talk-and-order-taking']).toEqual({
      scenarios: 2,
      questions: 40,
      vocabReferences: 60,
      publishedConversations: 2,
      draftCatchThePointBanks: 2,
      draftVocabFocusPools: 2,
    });
    expect(readiness.inventory.byUnit['handling-complaint']).toEqual({
      scenarios: 2,
      questions: 40,
      vocabReferences: 106,
      publishedConversations: 2,
      draftCatchThePointBanks: 2,
      draftVocabFocusPools: 2,
    });
    expect(readiness.audio).toMatchObject({
      totalAssets: 0,
      readyAssets: 0,
      reviewedAssets: 0,
      pendingAssets: 0,
      failedAssets: 0,
      reviewedQuestionAudioCount: 0,
      reviewedVocabAudioCount: 0,
    });

    const preview = await previewStagingQaContentInitialization(client.db);
    expect(preview.ok).toBe(true);
    expect(preview.seededUnits).toEqual([]);
    expect(preview.existingUnits).toEqual([...STAGING_QA_UNIT_SLUGS]);
    expect(preview.units.every((unit) => unit.action === 'preserve')).toBe(
      true,
    );
  });

  test('exposes a complete readiness matrix per Unit, Scenario and Activity', () => {
    expect(readiness.matrix).toHaveLength(12);
    const keys = new Set<string>();
    for (const row of readiness.matrix) {
      expect(typeof row.unitSlug).toBe('string');
      expect(typeof row.unitTitle).toBe('string');
      expect(typeof row.scenarioSlug).toBe('string');
      expect(typeof row.scenarioTitle).toBe('string');
      expect(typeof row.activityType).toBe('string');
      expect(row.unitTitle?.startsWith('[SYNTHETIC] ')).toBe(true);
      expect(row.missingPrerequisites).toEqual(
        expect.arrayContaining([...STAGING_QA_OPEN_POLICY_IDS]),
      );
      expect(row.errors).toEqual([]);
      expect(row.evidence.unitSealed).toBe(true);
      expect(row.evidence.scenarioSealed).toBe(true);
      expect(row.evidence.syntheticMarker).toBe(true);
      expect(row.evidence.catalogDiscoverable).toBe(true);
      expect(row.availableContent.unitMaterialsPresent).toBe(true);
      expect(row.availableContent.scenarioMaterialsPresent).toBe(true);
      expect(row.availableContent.unitObjectivesCount).toBeGreaterThan(0);
      expect(row.availableContent.scenarioObjectivesCount).toBeGreaterThan(0);
      keys.add(`${row.unitSlug}/${row.scenarioSlug}/${row.activityType}`);
    }
    expect(keys.size).toBe(12);
  });

  test('keeps Meet the Guest published with validated configs', () => {
    const conversationRows = readiness.matrix.filter(
      (row) => row.activityType === 'conversation',
    );
    expect(conversationRows).toHaveLength(4);
    for (const row of conversationRows) {
      expect(row.availableContent.conversationConfigPublished).toBe(true);
      expect(row.availableContent.publicationState).toBe('published');
      expect(row.availableContent.conversation).not.toBeNull();
      expect(row.availableContent.conversation?.guestNamePresent).toBe(true);
      expect(row.availableContent.conversation?.studentRolePresent).toBe(true);
      expect(
        row.availableContent.conversation?.referenceDialogueCount,
      ).toBeGreaterThan(0);
      expect(
        row.availableContent.conversation?.simulationFactCount,
      ).toBeGreaterThan(0);
      expect(row.qaReadiness).toEqual({
        runnable: true,
        state: 'runnable',
        reasons: [],
      });
    }
  });

  test('keeps Catch the Point and Language Boost as honest drafts without audio', () => {
    const activityRows = readiness.matrix.filter(
      (row) => row.activityType === 'activity',
    );
    expect(activityRows).toHaveLength(4);
    for (const row of activityRows) {
      expect(row.availableContent.questionCount).toBe(20);
      expect(row.availableContent.eligibleQuestionCount).toBe(20);
      expect(row.availableContent.sourceKeys).toHaveLength(20);
      expect(row.availableContent.questionTypeCounts).toEqual({
        true_false: 5,
        short_answer: 5,
        sentence_completion: 5,
        case_study: 5,
      });
      expect(row.availableContent.reviewedAudioCount).toBe(0);
      expect(row.availableContent.spokenConfiguration?.questionBankMode).toBe(
        'categorized',
      );
      expect(row.missingPrerequisites).toEqual(
        expect.arrayContaining([
          'draft_state',
          'missing_reviewed_audio',
          'policy_configuration_null',
        ]),
      );
      expect(row.qaReadiness.runnable).toBe(false);
      expect(row.qaReadiness.state).toBe('draft');
      expect(row.evidence.expectedQuestionCount).toBe(20);
      expect(row.evidence.actualQuestionCount).toBe(20);
    }

    const vocabRows = readiness.matrix.filter(
      (row) => row.activityType === 'vocab_focus',
    );
    expect(vocabRows).toHaveLength(4);
    for (const row of vocabRows) {
      const fixture = scenarioBySlug.get(row.scenarioSlug);
      expect(fixture).toBeDefined();
      expect(row.availableContent.vocabReferenceCount).toBe(
        fixture?.vocabFocus?.references.length ?? 0,
      );
      expect(row.availableContent.vocabConfiguration?.itemCount).toBeNull();
      expect(row.availableContent.vocabConfiguration?.minimumScore).toBeNull();
      expect(
        row.availableContent.vocabConfiguration?.referenceAudioEnabled,
      ).toBeNull();
      expect(row.availableContent.reviewedAudioCount).toBe(0);
      expect(row.missingPrerequisites).toEqual(
        expect.arrayContaining([
          'draft_state',
          'missing_reviewed_audio',
          'policy_configuration_null',
        ]),
      );
      expect(row.qaReadiness.runnable).toBe(false);
      expect(row.qaReadiness.state).toBe('draft');
    }
  });

  test('projects only published conversational content into the Student catalog', async () => {
    const page = await listPublishedUnits(client.db, new URLSearchParams());
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    expect(page.page.items.map((item) => item.slug).sort()).toEqual(
      [...STAGING_QA_UNIT_SLUGS].sort(),
    );

    for (const unitSlug of STAGING_QA_UNIT_SLUGS) {
      const unit = await getPublishedUnit(client.db, unitSlug);
      expect(unit.ok).toBe(true);
      if (!unit.ok) continue;
      expect(unit.unit.title.startsWith('[SYNTHETIC] ')).toBe(true);
      expect(unit.unit.scenarios).toHaveLength(2);
      for (const scenario of unit.unit.scenarios) {
        expect(scenario.activities).toEqual([
          { activityType: 'conversation', available: true },
          { activityType: 'activity', available: false },
          { activityType: 'vocab_focus', available: false },
        ]);
      }
    }

    for (const scenario of scenarioSpecs) {
      const unitSlug = SEED_UNITS.find((unit) =>
        unit.scenarios.some((entry) => entry.slug === scenario.slug),
      )!.slug;
      const published = await getPublishedScenario(
        client.db,
        unitSlug,
        scenario.slug,
      );
      expect(published.ok).toBe(true);
      if (!published.ok) continue;
      expect(published.scenario.title).toBe(scenario.title);
      expect(published.scenario.context).toEqual({
        setting: scenario.context.setting,
        studentRole: scenario.context.studentRole,
        brief: scenario.context.brief,
      });
    }
  });

  test('keeps referential integrity across units, scenarios, configs and children', async () => {
    const [counts] = await sql`
      SELECT
        (SELECT count(*)::int FROM app.learning_units) AS units,
        (SELECT count(*)::int FROM app.scenarios) AS scenarios,
        (SELECT count(*)::int FROM app.activity_configurations) AS configurations,
        (SELECT count(*)::int FROM app.activity_configurations
          WHERE enabled AND published_version_id IS NOT NULL) AS published_configs,
        (SELECT count(*)::int FROM app.activity_configuration_versions
          WHERE sealed_at IS NOT NULL) AS sealed_versions,
        (SELECT count(*)::int FROM app.conversation_configurations) AS conversation_configs,
        (SELECT count(*)::int FROM app.activity_questions) AS questions,
        (SELECT count(*)::int FROM app.vocab_references) AS vocab_references,
        (SELECT count(*)::int FROM app.synthetic_provenance) AS provenance
    `;
    expect(counts).toEqual({
      units: 2,
      scenarios: 4,
      configurations: 12,
      published_configs: 4,
      sealed_versions: 4,
      conversation_configs: 4,
      questions: 80,
      vocab_references: 166,
      provenance: 0,
    });

    const configTypes = await sql`
      SELECT activity_type,
             count(*)::int AS total,
             count(*) FILTER (WHERE enabled)::int AS enabled
        FROM app.activity_configurations
       GROUP BY activity_type
       ORDER BY activity_type
    `;
    expect(configTypes).toEqual([
      { activity_type: 'activity', total: 4, enabled: 0 },
      { activity_type: 'conversation', total: 4, enabled: 4 },
      { activity_type: 'vocab_focus', total: 4, enabled: 0 },
    ]);

    const [orphans] = await sql`
      SELECT
        (SELECT count(*)::int FROM app.scenarios s
          JOIN app.learning_units lu ON lu.id = s.unit_id
          JOIN app.learning_unit_versions luv ON luv.id = lu.published_version_id
          WHERE luv.unit_id = lu.id AND luv.sealed_at IS NOT NULL) AS scenarios,
        (SELECT count(*)::int FROM app.activity_configurations ac
          JOIN app.scenarios s ON s.id = ac.scenario_id
          JOIN app.scenario_versions sv ON sv.id = s.published_version_id
          WHERE sv.scenario_id = s.id AND sv.sealed_at IS NOT NULL) AS configs
    `;
    expect(orphans).toEqual({ scenarios: 4, configs: 12 });
  });

  test('preserves existing content and Lecturer edits across idempotent reruns', async () => {
    const editedText = `Lecturer edited staging question ${randomSuffix()}`;
    const edited = await sql`
      UPDATE app.activity_questions q
         SET question_text = ${editedText}
        FROM app.activity_configuration_versions acv
        JOIN app.activity_configurations ac
          ON ac.id = acv.configuration_id
        JOIN app.scenarios s ON s.id = ac.scenario_id
       WHERE q.configuration_version_id = acv.id
         AND acv.sealed_at IS NULL
         AND ac.activity_type = 'activity'
         AND s.slug = 'indecisive-guest-dietary-requirements'
         AND q.source_key = 'U2-C1-01'
      RETURNING q.id
    `;
    expect(edited).toHaveLength(1);

    const before = await sql`
      SELECT
        (SELECT count(*)::int FROM app.learning_units) AS units,
        (SELECT count(*)::int FROM app.scenarios) AS scenarios,
        (SELECT count(*)::int FROM app.activity_configuration_versions) AS versions,
        (SELECT count(*)::int FROM app.activity_questions) AS questions,
        (SELECT count(*)::int FROM app.vocab_references) AS vocab
    `;

    const preview = await previewStagingQaContentInitialization(client.db);
    expect(preview.ok).toBe(true);
    expect(preview.existingUnits).toEqual([...STAGING_QA_UNIT_SLUGS]);
    expect(preview.seededUnits).toEqual([]);

    const rerun = await seedStagingQaContent(client.db);
    expect(rerun.ok).toBe(true);
    expect(rerun.seededUnits).toEqual([]);
    expect(rerun.existingUnits).toEqual([...STAGING_QA_UNIT_SLUGS]);
    expect(rerun.scenarios).toBe(0);
    expect(rerun.publishedActivities).toBe(0);
    expect(rerun.draftActivities).toBe(0);
    expect(rerun.historyBefore).toEqual(rerun.historyAfter);

    const after = await sql`
      SELECT
        (SELECT count(*)::int FROM app.learning_units) AS units,
        (SELECT count(*)::int FROM app.scenarios) AS scenarios,
        (SELECT count(*)::int FROM app.activity_configuration_versions) AS versions,
        (SELECT count(*)::int FROM app.activity_questions) AS questions,
        (SELECT count(*)::int FROM app.vocab_references) AS vocab
    `;
    expect(after).toEqual(before);

    const [preserved] = await sql`
      SELECT q.question_text
        FROM app.activity_questions q
        JOIN app.activity_configuration_versions acv
          ON acv.id = q.configuration_version_id
        JOIN app.activity_configurations ac
          ON ac.id = acv.configuration_id
        JOIN app.scenarios s ON s.id = ac.scenario_id
       WHERE s.slug = 'indecisive-guest-dietary-requirements'
         AND q.source_key = 'U2-C1-01'
         AND acv.sealed_at IS NULL
       LIMIT 1
    `;
    expect(preserved.question_text).toBe(editedText);

    const afterRerun = await evaluateStagingQaContentReadiness(client.db);
    expect(afterRerun.ready).toBe(true);
    expect(afterRerun.qaRunnable).toBe(true);
  });

  test('creates zero fabricated history, analytics, consent, banner or accounts rows', async () => {
    const snapshot = await assertNoStagingFabricatedHistory(client.db);
    expect(snapshot).toEqual(await snapshotStagingQaHistory(client.db));
    expect(Object.values(snapshot).every((count) => count === 0)).toBe(true);

    const [counts] = await sql`
      SELECT
        (SELECT count(*)::int FROM app.practice_sessions) AS practice_sessions,
        (SELECT count(*)::int FROM app.assessment_results) AS assessment_results,
        (SELECT count(*)::int FROM app.ai_usage_records) AS ai_usage_records,
        (SELECT count(*)::int FROM app.research_consents) AS research_consents,
        (SELECT count(*)::int FROM app.banners) AS banners,
        (SELECT count(*)::int FROM app.user_profiles) AS profiles
    `;
    expect(counts).toEqual({
      practice_sessions: 0,
      assessment_results: 0,
      ai_usage_records: 0,
      research_consents: 0,
      banners: 0,
      profiles: 0,
    });
  });

  test('treats an unready audio association as missing and never claims it is ready', async () => {
    const [asset] = await sql`
      INSERT INTO app.learning_assets (object_key, kind, content_type, state)
      VALUES (
        ${`staging-missing-audio-${randomSuffix()}`},
        'activity_question_audio',
        'audio/wav',
        'pending'
      )
      RETURNING id
    `;
    try {
      const attached = await sql`
        UPDATE app.activity_questions q
           SET audio_asset_id = ${asset.id}
          FROM app.activity_configuration_versions acv
          JOIN app.activity_configurations ac
            ON ac.id = acv.configuration_id
          JOIN app.scenarios s ON s.id = ac.scenario_id
         WHERE q.configuration_version_id = acv.id
           AND acv.sealed_at IS NULL
           AND ac.activity_type = 'activity'
           AND s.slug = 'indecisive-guest-dietary-requirements'
           AND q.source_key = 'U2-C1-01'
        RETURNING q.id
      `;
      expect(attached).toHaveLength(1);

      const withMissingAsset = await evaluateStagingQaContentReadiness(
        client.db,
      );
      expect(withMissingAsset.ready).toBe(false);
      const row = withMissingAsset.matrix.find(
        (entry) =>
          entry.unitSlug === 'menu-talk-and-order-taking' &&
          entry.scenarioSlug === 'indecisive-guest-dietary-requirements' &&
          entry.activityType === 'activity',
      );
      expect(row).toBeDefined();
      expect(row?.availableContent.reviewedAudioCount).toBe(0);
      expect(row?.missingPrerequisites).toEqual(
        expect.arrayContaining([
          'unready_audio_asset',
          'missing_reviewed_audio',
        ]),
      );
      expect(row?.qaReadiness.runnable).toBe(false);
      expect(row?.errors.join(' ')).toContain(
        'audio asset is pending, not ready',
      );
      expect(withMissingAsset.audio).toMatchObject({
        totalAssets: 1,
        readyAssets: 0,
        reviewedAssets: 0,
        pendingAssets: 1,
      });
      expect(withMissingAsset.audio.byKind.activity_question_audio).toBe(1);
    } finally {
      await sql`
        UPDATE app.activity_questions q
           SET audio_asset_id = NULL
          FROM app.activity_configuration_versions acv
          JOIN app.activity_configurations ac
            ON ac.id = acv.configuration_id
          JOIN app.scenarios s ON s.id = ac.scenario_id
         WHERE q.configuration_version_id = acv.id
           AND acv.sealed_at IS NULL
           AND ac.activity_type = 'activity'
           AND s.slug = 'indecisive-guest-dietary-requirements'
           AND q.source_key = 'U2-C1-01'
          AND q.audio_asset_id = ${asset.id}
      `;
      await sql`DELETE FROM app.learning_assets WHERE id = ${asset.id}`;
    }
  });
});

const reviewerId = Bun.randomUUIDv7();
const objects = new Map<string, Uint8Array>();
const storage = {
  async putGeneratedObject(input: { objectKey: string; bytes: Uint8Array }) {
    objects.set(input.objectKey, input.bytes);
    return {
      byteSize: input.bytes.byteLength,
      sha256: createHash('sha256').update(input.bytes).digest('hex'),
    };
  },
  async getStoredObject(objectKey: string) {
    const bytes = objects.get(objectKey);
    return bytes ? { bytes } : null;
  },
  async deleteObject(objectKey: string) {
    objects.delete(objectKey);
  },
} as unknown as AssetStoragePort;

describe('staging audio seeding', () => {
  beforeAll(async () => {
    await resetAndMigrate(sql);
    const authUserId = `lecturer-${randomSuffix()}`;
    const now = new Date();
    await client.db.insert(users).values({
      id: authUserId,
      name: 'Seed Lecturer',
      email: `${authUserId}@example.test`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await client.db.insert(userProfiles).values({
      id: reviewerId,
      authUserId,
      slug: `usr-${crypto.randomUUID().replaceAll('-', '')}`,
      role: 'lecturer',
      status: 'active',
    });
    await seedStagingQaContent(client.db);
  }, 60_000);

  const vocabTexts = new Set(VOCAB_AUDIO.items().map((item) => item.text));
  const draftVersion = (scenarioSlug: string) => sql`
    SELECT v.id FROM app.activity_configuration_versions v
    JOIN app.activity_configurations c ON c.id = v.configuration_id
    JOIN app.scenarios s ON s.id = c.scenario_id
    WHERE c.activity_type = 'vocab_focus' AND s.slug = ${scenarioSlug}
  `;

  test('publishes reviewed audio and leaves Lecturer changes alone', async () => {
    await sql`
      UPDATE app.activity_questions SET question_text = 'Edited by a Lecturer'
      WHERE source_key = (
        SELECT min(source_key) FROM app.activity_questions
      )
    `;
    // One Lecturer-changed setting, and one draft from before sentences.
    const [edited] = await draftVersion(SEED_UNITS[0]!.scenarios[0]!.slug);
    await sql`
      UPDATE app.vocab_configurations SET item_count = 9
      WHERE configuration_version_id = ${edited.id}
    `;
    const [older] = await draftVersion(SEED_UNITS[1]!.scenarios[0]!.slug);
    await sql`
      DELETE FROM app.vocab_references
      WHERE configuration_version_id = ${older.id} AND text_kind = 'sentence'
    `;
    const report = await seedStagingAudio({
      db: client.db,
      storage,
      reviewerId,
    });

    expect(report.published).toHaveLength(6);
    expect(report.skipped.map((entry) => entry.reason).sort()).toEqual([
      'questions_edited',
      'settings_edited',
    ]);
    const references = SEED_UNITS.flatMap((unit) => unit.scenarios).reduce(
      (total, scenario) =>
        total + (scenario.vocabFocus?.references.length ?? 0),
      -SEED_UNITS[0]!.scenarios[0]!.vocabFocus!.references.length,
    );
    expect(report.attached).toBe(60 + references);
    const uploaded = 60 + vocabTexts.size;
    const [assets] = await sql`
      SELECT count(*)::int AS total, count(reviewed_at)::int AS reviewed
      FROM app.learning_assets
    `;
    expect(assets).toEqual({ total: uploaded, reviewed: uploaded });
    const readiness = await evaluateStagingQaContentReadiness(client.db);
    expect(readiness.ready).toBe(true);
    expect(
      readiness.matrix.filter(
        (row) =>
          row.activityType !== 'conversation' && row.qaReadiness.runnable,
      ),
    ).toHaveLength(6);
  }, 60_000);

  test('selects from every published bank and vocabulary list', async () => {
    const published = await sql`
      SELECT scenario_id AS "scenarioId",
             published_version_id AS "versionId",
             activity_type AS "activityType"
      FROM app.activity_configurations
      WHERE activity_type <> 'conversation' AND published_version_id IS NOT NULL
    `;
    expect(published).toHaveLength(6);
    for (const entry of published) {
      const scope = { studentId: reviewerId, scenarioId: entry.scenarioId };
      const selection =
        entry.activityType === 'activity'
          ? await loadQuestionPool(client.db, entry.versionId).then((pool) =>
              client.db.transaction((tx) =>
                selectCategorizedQuestionPackage(tx, { ...scope, pool }),
              ),
            )
          : await loadVocabPool(client.db, entry.versionId).then((pool) =>
              client.db.transaction((tx) =>
                selectVocabReferences(tx, { ...scope, pool, targetCount: 5 }),
              ),
            );
      expect(selection).toMatchObject({ ok: true });
    }
  }, 60_000);

  test('does not duplicate or touch anything on a second run', async () => {
    const before = objects.size;
    const report = await seedStagingAudio({
      db: client.db,
      storage,
      reviewerId,
    });

    expect(report.attached).toBe(0);
    expect(report.published).toEqual([]);
    expect(report.skipped).toHaveLength(8);
    expect(objects.size).toBe(before);
  }, 60_000);
});
