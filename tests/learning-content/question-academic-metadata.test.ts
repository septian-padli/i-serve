import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  checkActivityReadiness,
  getActivityConfig,
  publishActivityConfig,
  putActivityConfig,
} from '../../src/features/learning-content/activity-config-service';
import {
  batchUpdateQuestions,
  createQuestion,
  deleteQuestion,
  listQuestions,
  updateQuestion,
} from '../../src/features/learning-content/question-bank-service';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createProfile,
  createReadyAudioAsset,
  createSealedAiBundle,
  createSealedScenario,
  createSealedUnit,
  createSql,
  databaseUrl,
  resetAndMigrate,
} from '../database/helpers';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required');
}

const CONFIG = {
  replayLimit: null,
  showQuestionText: null,
  maxAnswerDurationMs: null,
  maxAnswerSubmissions: null,
};

let sql: SQL;
let client: DatabaseClient;

async function createDraftBank(unitSlug: string, scenarioSlug: string) {
  const { unitId } = await createSealedUnit(sql, unitSlug);
  const { scenarioId } = await createSealedScenario(sql, unitId, scenarioSlug);
  const res = await putActivityConfig(
    client.db,
    unitSlug,
    scenarioSlug,
    'activity',
    '*',
    null,
    { activityType: 'activity', configuration: CONFIG },
  );
  if (!res.ok) throw new Error(`config create failed: ${res.failure.detail}`);
  return { unitId, scenarioId, etag: res.etag };
}

async function createCategorizedQuestion(
  unitSlug: string,
  scenarioSlug: string,
  etag: string,
  input: {
    position: number;
    questionType:
      | 'true_false'
      | 'short_answer'
      | 'sentence_completion'
      | 'case_study'
      | null;
    sourceKey: string | null;
    questionText?: string;
    audioAssetId?: string | null;
  },
) {
  const res = await createQuestion(client.db, unitSlug, scenarioSlug, etag, {
    questionText: input.questionText ?? `Question ${input.position}?`,
    questionType: input.questionType,
    sourceKey: input.sourceKey,
    referenceAnswer: 'Reference answer.',
    expectedPoints: ['point'],
    eligible: true,
    position: input.position,
    audioAssetId: input.audioAssetId ?? null,
  });
  if (!res.ok) throw new Error(`question create failed: ${res.failure.detail}`);
  return res;
}

/**
 * Builds a sealed, published bank directly in SQL so the draft-fork path can be
 * exercised with categorized metadata: application publication is blocked for
 * categorized banks until B04 adds category-aware selection.
 */
async function createPublishedCategorizedBank(
  unitSlug: string,
  scenarioSlug: string,
) {
  const { unitId } = await createSealedUnit(sql, unitSlug);
  const { scenarioId } = await createSealedScenario(sql, unitId, scenarioSlug);
  const lecturer = await createProfile(sql, 'lecturer');
  const ai = await createSealedAiBundle(sql, 'activity');
  const [activity] = await sql`
    INSERT INTO app.activity_configurations (scenario_id, activity_type)
    VALUES (${scenarioId}, 'activity') RETURNING id
  `;
  const [version] = await sql`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (${activity.id}, 1, 'activity', ${ai.aiConfigurationVersionId})
    RETURNING id
  `;
  await sql`
    INSERT INTO app.spoken_activity_configurations
      (configuration_version_id, question_bank_mode)
    VALUES (${version.id}, 'categorized')
  `;
  const types = [
    'true_false',
    'short_answer',
    'sentence_completion',
    'case_study',
    'case_study',
  ] as const;
  for (const [index, questionType] of types.entries()) {
    const questionText = `Published question ${index + 1}?`;
    const assetId = await createReadyAudioAsset(
      sql,
      lecturer.profileId,
      ai.aiConfigurationVersionId,
      questionText,
    );
    await sql`
      INSERT INTO app.activity_questions
        (configuration_version_id, question_text, question_type, source_key,
         reference_answer, expected_points, position, audio_asset_id)
      VALUES (${version.id}, ${questionText},
              ${questionType}, ${`U2-C1-0${index + 1}`}, 'Reference.',
              ${['point']}::jsonb, ${index + 1}, ${assetId})
    `;
  }
  await sql`
    UPDATE app.activity_configuration_versions SET sealed_at = now()
     WHERE id = ${version.id}
  `;
  await sql`
    UPDATE app.activity_configurations
       SET published_version_id = ${version.id}, enabled = true
     WHERE id = ${activity.id}
  `;
  return { versionId: version.id, scenarioId };
}

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
  client = createDatabaseClient(databaseUrl());
});

afterAll(async () => {
  await client.close();
  await sql.close();
});

describe('question academic metadata', () => {
  test('rejects unknown categories and malformed source keys', async () => {
    const { etag } = await createDraftBank('b03-invalid-unit', 'b03-invalid');

    const badCategory = await createQuestion(
      client.db,
      'b03-invalid-unit',
      'b03-invalid',
      etag,
      {
        questionText: 'Is this categorized?',
        questionType: 'essay',
        sourceKey: null,
        referenceAnswer: null,
        expectedPoints: [],
        eligible: true,
        position: 1,
        audioAssetId: null,
      },
    );
    expect(badCategory.ok).toBe(false);
    if (badCategory.ok) return;
    expect(badCategory.failure.status).toBe(422);
    expect(badCategory.failure.code).toBe('VALIDATION_FAILED');

    const badSourceKey = await createQuestion(
      client.db,
      'b03-invalid-unit',
      'b03-invalid',
      etag,
      {
        questionText: 'Is this source key valid?',
        questionType: 'true_false',
        sourceKey: 'U2 C1 01',
        referenceAnswer: null,
        expectedPoints: [],
        eligible: true,
        position: 1,
        audioAssetId: null,
      },
    );
    expect(badSourceKey.ok).toBe(false);
    if (badSourceKey.ok) return;
    expect(badSourceKey.failure.status).toBe(422);
  });

  test('persists category and source key with derived maximum points', async () => {
    const { etag } = await createDraftBank('b03-create-unit', 'b03-create');

    const trueFalse = await createCategorizedQuestion(
      'b03-create-unit',
      'b03-create',
      etag,
      { position: 1, questionType: 'true_false', sourceKey: 'U2-C1-01' },
    );
    expect(trueFalse.question.questionType).toBe('true_false');
    expect(trueFalse.question.sourceKey).toBe('U2-C1-01');
    expect(trueFalse.question.maxPoints).toBe(1);
    expect(trueFalse.question.questionKey).not.toBe('U2-C1-01');

    const caseStudy = await createCategorizedQuestion(
      'b03-create-unit',
      'b03-create',
      trueFalse.etag,
      { position: 2, questionType: 'case_study', sourceKey: 'U2-C4-01' },
    );
    expect(caseStudy.question.maxPoints).toBe(2);

    const page = await listQuestions(
      client.db,
      'b03-create-unit',
      'b03-create',
      new URLSearchParams(),
    );
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    expect(page.page.items.map((item) => item.maxPoints)).toEqual([1, 2]);

    const [row] = await sql`
      SELECT question_type, source_key, question_key
        FROM app.activity_questions
       WHERE configuration_version_id = (
         SELECT acv.id
           FROM app.activity_configuration_versions acv
           JOIN app.activity_configurations ac ON ac.id = acv.configuration_id
           JOIN app.scenarios s ON s.id = ac.scenario_id
          WHERE s.slug = 'b03-create'
       )
       ORDER BY position
    `;
    expect(row.question_type).toBe('true_false');
    expect(row.source_key).toBe('U2-C1-01');
    expect(row.question_key).not.toBe('U2-C1-01');
  });

  test('rejects duplicate source keys on create and batch', async () => {
    const { etag } = await createDraftBank('b03-dupe-unit', 'b03-dupe');

    const first = await createCategorizedQuestion(
      'b03-dupe-unit',
      'b03-dupe',
      etag,
      { position: 1, questionType: 'true_false', sourceKey: 'U5-C1-01' },
    );
    const second = await createCategorizedQuestion(
      'b03-dupe-unit',
      'b03-dupe',
      first.etag,
      { position: 2, questionType: 'short_answer', sourceKey: 'U5-C1-02' },
    );

    const duplicateCreate = await createQuestion(
      client.db,
      'b03-dupe-unit',
      'b03-dupe',
      second.etag,
      {
        questionText: 'Duplicate?',
        questionType: 'true_false',
        sourceKey: 'U5-C1-01',
        referenceAnswer: null,
        expectedPoints: [],
        eligible: true,
        position: 3,
        audioAssetId: null,
      },
    );
    expect(duplicateCreate.ok).toBe(false);
    if (duplicateCreate.ok) return;
    expect(duplicateCreate.failure.status).toBe(409);
    expect(duplicateCreate.failure.code).toBe('INVALID_TRANSITION');

    const batchRes = await batchUpdateQuestions(
      client.db,
      'b03-dupe-unit',
      'b03-dupe',
      second.etag,
      {
        updates: [
          {
            questionKey: first.question.questionKey,
            questionText: first.question.questionText,
            questionType: first.question.questionType,
            sourceKey: 'U5-C1-02',
            referenceAnswer: first.question.referenceAnswer,
            expectedPoints: first.question.expectedPoints,
            eligible: true,
            position: 1,
          },
          {
            questionKey: second.question.questionKey,
            questionText: second.question.questionText,
            questionType: second.question.questionType,
            sourceKey: 'U5-C1-02',
            referenceAnswer: second.question.referenceAnswer,
            expectedPoints: second.question.expectedPoints,
            eligible: true,
            position: 2,
          },
        ],
      },
    );
    expect(batchRes.ok).toBe(false);
    if (batchRes.ok) return;
    expect(batchRes.failure.status).toBe(409);

    // Clearing a source key frees it for another question in the same batch.
    const reused = await batchUpdateQuestions(
      client.db,
      'b03-dupe-unit',
      'b03-dupe',
      second.etag,
      {
        updates: [
          {
            questionKey: first.question.questionKey,
            questionText: first.question.questionText,
            questionType: first.question.questionType,
            sourceKey: null,
            referenceAnswer: first.question.referenceAnswer,
            expectedPoints: first.question.expectedPoints,
            eligible: true,
            position: 1,
          },
          {
            questionKey: second.question.questionKey,
            questionText: second.question.questionText,
            questionType: second.question.questionType,
            sourceKey: 'U5-C1-01',
            referenceAnswer: second.question.referenceAnswer,
            expectedPoints: second.question.expectedPoints,
            eligible: true,
            position: 2,
          },
        ],
      },
    );
    expect(reused.ok).toBe(true);
    if (!reused.ok) return;
    expect(reused.items.map((item) => item.sourceKey)).toEqual([
      null,
      'U5-C1-01',
    ]);

    // Assigning an already-held key while the holder is cleared in the same
    // batch must not hit the non-deferrable unique index.
    const moved = await batchUpdateQuestions(
      client.db,
      'b03-dupe-unit',
      'b03-dupe',
      reused.etag,
      {
        updates: [
          {
            questionKey: first.question.questionKey,
            questionText: first.question.questionText,
            questionType: first.question.questionType,
            sourceKey: 'U5-C1-01',
            referenceAnswer: first.question.referenceAnswer,
            expectedPoints: first.question.expectedPoints,
            eligible: true,
            position: 1,
          },
          {
            questionKey: second.question.questionKey,
            questionText: second.question.questionText,
            questionType: second.question.questionType,
            sourceKey: null,
            referenceAnswer: second.question.referenceAnswer,
            expectedPoints: second.question.expectedPoints,
            eligible: true,
            position: 2,
          },
        ],
      },
    );
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.items.map((item) => item.sourceKey)).toEqual([
      'U5-C1-01',
      null,
    ]);
  });

  test('batch save persists metadata atomically and keeps audio for unchanged text', async () => {
    const { etag } = await createDraftBank('b03-batch-unit', 'b03-batch');
    const lecturer = await createProfile(sql, 'lecturer');
    const ai = await createSealedAiBundle(sql, 'activity');
    const questionText = 'The guest avoids nuts?';
    // The service only keeps audio while the stored source digest matches the
    // question text, so the fixture asset is created with that digest. Reviewed
    // assets are immutable, so the digest cannot be patched afterwards.
    const sourceDigest = computeTtsSourceDigest({
      text: questionText,
      kind: 'activity_question_audio',
    });
    const [asset] = await sql`
      INSERT INTO app.learning_assets
        (object_key, kind, content_type, byte_size, sha256, state, verified_at,
         source_digest, ai_configuration_version_id, generation_metadata,
         reviewed_at, reviewed_by)
      VALUES (
        ${`synthetic/${crypto.randomUUID()}.wav`}, 'activity_question_audio',
        'audio/wav', 128000, ${sourceDigest}, 'ready', now(), ${sourceDigest},
        ${ai.aiConfigurationVersionId},
        ${{ provider: 'synthetic', voice: 'synthetic' }}::jsonb,
        now(), ${lecturer.profileId}
      )
      RETURNING id
    `;
    const assetId = asset.id as string;

    const first = await createCategorizedQuestion(
      'b03-batch-unit',
      'b03-batch',
      etag,
      {
        position: 1,
        questionType: 'true_false',
        sourceKey: 'U2-C1-01',
        questionText,
        audioAssetId: assetId,
      },
    );
    expect(first.question.audioAssetId).toBe(assetId);

    const saved = await batchUpdateQuestions(
      client.db,
      'b03-batch-unit',
      'b03-batch',
      first.etag,
      {
        updates: [
          {
            questionKey: first.question.questionKey,
            questionText: first.question.questionText,
            questionType: 'case_study',
            sourceKey: 'U2-C4-01',
            referenceAnswer: 'Updated reference answer only.',
            expectedPoints: first.question.expectedPoints,
            eligible: true,
            position: 1,
          },
        ],
      },
    );
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    // A metadata-only edit still rotates the configuration ETag.
    expect(saved.etag).not.toBe(first.etag);
    const [updated] = saved.items;
    expect(updated.questionType).toBe('case_study');
    expect(updated.sourceKey).toBe('U2-C4-01');
    expect(updated.maxPoints).toBe(2);
    expect(updated.audioAssetId).toBe(assetId);

    // The individual update path keeps audio for a text-preserving change too.
    const metadataOnly = await updateQuestion(
      client.db,
      'b03-batch-unit',
      'b03-batch',
      updated.questionKey,
      saved.etag,
      {
        position: updated.position,
        questionType: updated.questionType,
        sourceKey: 'U2-C4-02',
        questionText: updated.questionText,
        referenceAnswer: updated.referenceAnswer,
        expectedPoints: updated.expectedPoints,
        eligible: true,
        // The update path keeps the existing audio by digest, not by payload.
        audioAssetId: null,
      },
    );
    expect(metadataOnly.ok).toBe(true);
    if (!metadataOnly.ok) return;
    expect(metadataOnly.question.audioAssetId).toBe(assetId);
    expect(metadataOnly.question.sourceKey).toBe('U2-C4-02');

    const retitled = await batchUpdateQuestions(
      client.db,
      'b03-batch-unit',
      'b03-batch',
      metadataOnly.etag,
      {
        updates: [
          {
            questionKey: metadataOnly.question.questionKey,
            questionText: 'Changed question text requiring new audio.',
            questionType: metadataOnly.question.questionType,
            sourceKey: metadataOnly.question.sourceKey,
            referenceAnswer: metadataOnly.question.referenceAnswer,
            expectedPoints: metadataOnly.question.expectedPoints,
            eligible: true,
            position: metadataOnly.question.position,
          },
        ],
      },
    );
    expect(retitled.ok).toBe(true);
    if (!retitled.ok) return;
    expect(retitled.items[0].audioAssetId).toBeNull();
  });

  test('draft fork clones category and source key metadata', async () => {
    const { versionId } = await createPublishedCategorizedBank(
      'b03-fork-unit',
      'b03-fork',
    );

    const config = await getActivityConfig(
      client.db,
      'b03-fork-unit',
      'b03-fork',
      'activity',
    );
    expect(config.ok).toBe(true);
    if (!config.ok) return;

    const published = await sql`
      SELECT question_key, question_type, source_key, audio_asset_id
        FROM app.activity_questions
       WHERE configuration_version_id = ${versionId}
       ORDER BY position
    `;
    const target = published[1] as {
      question_key: string;
      question_type: string;
      source_key: string;
      audio_asset_id: string;
    };

    const updated = await updateQuestion(
      client.db,
      'b03-fork-unit',
      'b03-fork',
      target.question_key,
      config.etag,
      {
        questionText: 'A revised published question?',
        questionType: target.question_type,
        sourceKey: target.source_key,
        referenceAnswer: 'Reference.',
        expectedPoints: ['point'],
        eligible: true,
        position: 2,
        audioAssetId: target.audio_asset_id,
      },
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    const [draft] = await sql`
      SELECT acv.id
        FROM app.activity_configuration_versions acv
        JOIN app.activity_configurations ac ON ac.id = acv.configuration_id
        JOIN app.scenarios s ON s.id = ac.scenario_id
       WHERE s.slug = 'b03-fork' AND acv.sealed_at IS NULL
       LIMIT 1
    `;
    expect(draft).toBeTruthy();

    const cloned = await sql`
      SELECT question_text, question_type, source_key
        FROM app.activity_questions
       WHERE configuration_version_id = ${draft.id}
       ORDER BY position
    `;
    expect(cloned).toHaveLength(5);
    const second = cloned[1] as {
      question_text: string;
      question_type: string;
      source_key: string;
    };
    expect(second.question_text).toBe('A revised published question?');
    expect(second.question_type).toBe(target.question_type);
    expect(second.source_key).toBe(target.source_key);
    const [draftMode] = await sql`
      SELECT question_bank_mode
        FROM app.spoken_activity_configurations
       WHERE configuration_version_id = ${draft.id}
    `;
    expect(draftMode.question_bank_mode).toBe('categorized');

    // The sealed version still owns its own values.
    const [sealed] = await sql`
      SELECT question_text, question_type, source_key
        FROM app.activity_questions
       WHERE configuration_version_id = ${versionId} AND position = 2
    `;
    expect(sealed.question_text).toBe('Published question 2?');
    expect(sealed.source_key).toBe(target.source_key);
  });

  test('keeps pre-B03 writer rows unclassified across a migration re-run', async () => {
    await createDraftBank('b03-migrate-unit', 'b03-migrate');
    const [version] = await sql`
      SELECT acv.id
        FROM app.activity_configuration_versions acv
        JOIN app.activity_configurations ac ON ac.id = acv.configuration_id
        JOIN app.scenarios s ON s.id = ac.scenario_id
       WHERE s.slug = 'b03-migrate'
    `;
    for (let position = 1; position <= 5; position += 1) {
      // Pre-B03 writer shape: no question_type / source_key columns are named.
      await sql`
        INSERT INTO app.activity_questions
          (configuration_version_id, question_text, reference_answer,
           expected_points, eligible, position)
        VALUES (${version.id}, ${`Legacy question ${position}?`},
                'Legacy reference.', ${['point']}::jsonb, true, ${position})
      `;
    }

    await runMigrations(databaseUrl());

    const rows = await sql`
      SELECT question_text, question_type, source_key
        FROM app.activity_questions
       WHERE configuration_version_id = ${version.id}
       ORDER BY position
    `;
    expect(rows).toHaveLength(5);
    for (const [index, row] of rows.entries()) {
      expect(row.question_text).toBe(`Legacy question ${index + 1}?`);
      expect(row.question_type).toBeNull();
      expect(row.source_key).toBeNull();
    }
  });

  test('readiness keeps the legacy gate for unclassified banks and adds category rules', async () => {
    const legacyBank = await createDraftBank('b03-ready-legacy', 'b03-legacy');
    const legacyReadiness = await checkActivityReadiness(
      client.db,
      'b03-ready-legacy',
      'b03-legacy',
      'activity',
    );
    expect(legacyReadiness.ok).toBe(true);
    if (!legacyReadiness.ok) return;
    const legacyCodes = legacyReadiness.readiness.issues.map(
      (issue) => issue.code,
    );
    expect(legacyCodes).toContain('INSUFFICIENT_QUESTIONS');
    expect(legacyCodes).not.toContain('INSUFFICIENT_CATEGORY_AUDIO');
    expect(legacyReadiness.readiness.activities[0]?.questionBankMode).toBe(
      'legacy',
    );

    // The server rejects a new unclassified question outright.
    const unclassifiedCreate = await createQuestion(
      client.db,
      'b03-ready-legacy',
      'b03-legacy',
      legacyBank.etag,
      {
        questionText: 'An unclassified new question?',
        questionType: null,
        sourceKey: null,
        referenceAnswer: null,
        expectedPoints: ['point'],
        eligible: true,
        position: 1,
        audioAssetId: null,
      },
    );
    expect(unclassifiedCreate.ok).toBe(false);
    if (unclassifiedCreate.ok) return;
    expect(unclassifiedCreate.failure.status).toBe(422);
    expect(unclassifiedCreate.failure.code).toBe('VALIDATION_FAILED');

    // Classifying even an ineligible question deliberately upgrades the bank.
    const ineligibleClassified = await createQuestion(
      client.db,
      'b03-ready-legacy',
      'b03-legacy',
      legacyBank.etag,
      {
        questionText: 'An ineligible classified question?',
        questionType: 'case_study',
        sourceKey: 'U2-C4-99',
        referenceAnswer: null,
        expectedPoints: ['point'],
        eligible: false,
        position: 1,
        audioAssetId: null,
      },
    );
    expect(ineligibleClassified.ok).toBe(true);
    if (!ineligibleClassified.ok) return;
    const upgraded = await checkActivityReadiness(
      client.db,
      'b03-ready-legacy',
      'b03-legacy',
      'activity',
    );
    expect(upgraded.ok).toBe(true);
    if (!upgraded.ok) return;
    expect(upgraded.readiness.activities[0]?.questionBankMode).toBe(
      'categorized',
    );
    expect(upgraded.readiness.issues.map((issue) => issue.code)).toContain(
      'INSUFFICIENT_CATEGORY_AUDIO',
    );

    // Deleting every question cannot downgrade the durable classification.
    const deleted = await deleteQuestion(
      client.db,
      'b03-ready-legacy',
      'b03-legacy',
      ineligibleClassified.question.questionKey,
      ineligibleClassified.etag,
    );
    expect(deleted.ok).toBe(true);
    const afterDelete = await checkActivityReadiness(
      client.db,
      'b03-ready-legacy',
      'b03-legacy',
      'activity',
    );
    expect(afterDelete.ok).toBe(true);
    if (!afterDelete.ok) return;
    expect(afterDelete.readiness.activities[0]?.questionBankMode).toBe(
      'categorized',
    );
    expect(afterDelete.readiness.issues.map((issue) => issue.code)).toContain(
      'INSUFFICIENT_CATEGORY_AUDIO',
    );

    const bank = await createDraftBank('b03-ready-unit', 'b03-ready');
    let etag = bank.etag;
    const composition = [
      ['true_false', 'U2-C1-01'],
      ['short_answer', 'U2-C2-01'],
      ['sentence_completion', 'U2-C3-01'],
      ['case_study', 'U2-C4-01'],
      ['case_study', 'U2-C4-02'],
    ] as const;
    for (const [index, [questionType, sourceKey]] of composition.entries()) {
      const created = await createCategorizedQuestion(
        'b03-ready-unit',
        'b03-ready',
        etag,
        { position: index + 1, questionType, sourceKey },
      );
      etag = created.etag;
    }

    const complete = await checkActivityReadiness(
      client.db,
      'b03-ready-unit',
      'b03-ready',
      'activity',
    );
    expect(complete.ok).toBe(true);
    if (!complete.ok) return;
    const completeCodes = complete.readiness.issues.map((issue) => issue.code);
    expect(completeCodes).toContain('INSUFFICIENT_CATEGORY_AUDIO');
    expect(completeCodes).not.toContain('INSUFFICIENT_QUESTION_CATEGORIES');
    expect(completeCodes).not.toContain('UNCLASSIFIED_QUESTIONS');

    const publishRes = await publishActivityConfig(
      client.db,
      'b03-ready-unit',
      'b03-ready',
      'activity',
      etag,
    );
    expect(publishRes.ok).toBe(false);
    if (publishRes.ok) return;
    expect(publishRes.failure.code).toBe('READINESS_FAILED');
    expect(
      publishRes.failure.issues?.map((issue) => issue.code) ?? [],
    ).toContain('INSUFFICIENT_CATEGORY_AUDIO');

    const page = await listQuestions(
      client.db,
      'b03-ready-unit',
      'b03-ready',
      new URLSearchParams(),
    );
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    const [first, second] = page.page.items;

    const partial = await batchUpdateQuestions(
      client.db,
      'b03-ready-unit',
      'b03-ready',
      etag,
      {
        updates: [
          {
            questionKey: page.page.items[4].questionKey,
            questionText: page.page.items[4].questionText,
            questionType: 'true_false',
            sourceKey: page.page.items[4].sourceKey,
            referenceAnswer: page.page.items[4].referenceAnswer,
            expectedPoints: page.page.items[4].expectedPoints,
            eligible: true,
            position: 5,
          },
        ],
      },
    );
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;

    const partialReadiness = await checkActivityReadiness(
      client.db,
      'b03-ready-unit',
      'b03-ready',
      'activity',
    );
    expect(partialReadiness.ok).toBe(true);
    if (!partialReadiness.ok) return;
    const partialCodes = partialReadiness.readiness.issues.map(
      (issue) => issue.code,
    );
    expect(partialCodes).toContain('INSUFFICIENT_QUESTION_CATEGORIES');

    const mixed = await batchUpdateQuestions(
      client.db,
      'b03-ready-unit',
      'b03-ready',
      partial.etag,
      {
        updates: [
          {
            questionKey: first.questionKey,
            questionText: first.questionText,
            questionType: null,
            sourceKey: first.sourceKey,
            referenceAnswer: first.referenceAnswer,
            expectedPoints: first.expectedPoints,
            eligible: true,
            position: first.position,
          },
          {
            questionKey: second.questionKey,
            questionText: second.questionText,
            questionType: second.questionType,
            sourceKey: second.sourceKey,
            referenceAnswer: second.referenceAnswer,
            expectedPoints: second.expectedPoints,
            eligible: true,
            position: second.position,
          },
        ],
      },
    );
    expect(mixed.ok).toBe(true);

    const mixedReadiness = await checkActivityReadiness(
      client.db,
      'b03-ready-unit',
      'b03-ready',
      'activity',
    );
    expect(mixedReadiness.ok).toBe(true);
    if (!mixedReadiness.ok) return;
    expect(
      mixedReadiness.readiness.issues.map((issue) => issue.code),
    ).toContain('UNCLASSIFIED_QUESTIONS');
  });
  test('clearing every category never downgrades a categorized bank', async () => {
    const bank = await createDraftBank('b03-mode-unit', 'b03-mode');
    let etag = bank.etag;
    const composition = [
      ['true_false', 'U9-C1-01'],
      ['short_answer', 'U9-C1-02'],
      ['sentence_completion', 'U9-C1-03'],
      ['case_study', 'U9-C1-04'],
      ['case_study', 'U9-C1-05'],
    ] as const;
    for (const [index, [questionType, sourceKey]] of composition.entries()) {
      const created = await createCategorizedQuestion(
        'b03-mode-unit',
        'b03-mode',
        etag,
        { position: index + 1, questionType, sourceKey },
      );
      etag = created.etag;
    }
    const page = await listQuestions(
      client.db,
      'b03-mode-unit',
      'b03-mode',
      new URLSearchParams(),
    );
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    const cleared = await batchUpdateQuestions(
      client.db,
      'b03-mode-unit',
      'b03-mode',
      etag,
      {
        updates: page.page.items.map((question) => ({
          questionKey: question.questionKey,
          questionText: question.questionText,
          questionType: null,
          sourceKey: question.sourceKey,
          referenceAnswer: question.referenceAnswer,
          expectedPoints: question.expectedPoints,
          eligible: question.eligible,
          position: question.position,
        })),
      },
    );
    expect(cleared.ok).toBe(true);
    const readiness = await checkActivityReadiness(
      client.db,
      'b03-mode-unit',
      'b03-mode',
      'activity',
    );
    expect(readiness.ok).toBe(true);
    if (!readiness.ok) return;
    expect(readiness.readiness.activities[0]?.questionBankMode).toBe(
      'categorized',
    );
    const codes = readiness.readiness.issues.map((issue) => issue.code);
    expect(codes).toContain('UNCLASSIFIED_QUESTIONS');
    expect(codes).toContain('INSUFFICIENT_CATEGORY_AUDIO');
  });
  test('configuration update draft fork inherits the categorized bank mode', async () => {
    const published = await createPublishedCategorizedBank(
      'b03-putfork-unit',
      'b03-putfork',
    );
    const before = await getActivityConfig(
      client.db,
      'b03-putfork-unit',
      'b03-putfork',
      'activity',
    );
    expect(before.ok).toBe(true);
    if (!before.ok) return;

    const forked = await putActivityConfig(
      client.db,
      'b03-putfork-unit',
      'b03-putfork',
      'activity',
      null,
      before.etag,
      {
        activityType: 'activity',
        configuration: { ...CONFIG, replayLimit: 3 },
      },
    );
    expect(forked.ok).toBe(true);
    if (!forked.ok) return;

    const rows = (await sql`
      SELECT v.id, v.sealed_at, s.question_bank_mode
        FROM app.activity_configuration_versions v
        JOIN app.spoken_activity_configurations s
          ON s.configuration_version_id = v.id
       WHERE v.configuration_id = (
         SELECT id FROM app.activity_configurations
          WHERE scenario_id = ${published.scenarioId}
            AND activity_type = 'activity'
       )
       ORDER BY v.version_no
    `) as Array<{
      id: string;
      sealed_at: Date | null;
      question_bank_mode: string;
    }>;
    expect(rows).toHaveLength(2);
    const sealed = rows.find((row) => row.sealed_at !== null);
    const draft = rows.find((row) => row.sealed_at === null);
    expect(sealed?.question_bank_mode).toBe('categorized');
    expect(draft?.question_bank_mode).toBe('categorized');

    const readiness = await checkActivityReadiness(
      client.db,
      'b03-putfork-unit',
      'b03-putfork',
      'activity',
    );
    expect(readiness.ok).toBe(true);
    if (!readiness.ok) return;
    expect(readiness.readiness.activities[0]?.questionBankMode).toBe(
      'categorized',
    );
  });
});
