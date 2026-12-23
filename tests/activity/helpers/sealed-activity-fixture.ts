import type { SQL } from 'bun';
import { createDatabaseFacade } from '../../../src/infrastructure/database/client';
import { registerSyntheticProvenance } from '../../../src/features/conversation/synthetic-provenance';
import { getAssetStorage } from '../../../src/infrastructure/storage';
import { computeTtsSourceDigest } from '../../../src/infrastructure/ai/tts/mock-tts-generator';
import { SUPPLIED_CEFR_CRITERIA } from '../../conversation/helpers/sealed-fixture';
import { randomSuffix } from '../../database/helpers';

export interface SealedActivityFixture {
  unitId: string;
  unitSlug: string;
  unitVersionId: string;
  scenarioId: string;
  scenarioSlug: string;
  scenarioVersionId: string;
  activityId: string;
  configurationVersionId: string;
  aiConfigurationVersionId: string;
  rubricVersionId: string;
  questionKeys: string[];
  audioAssetIds: string[];
}

export async function createPublishedActivityFixture(
  sql: SQL,
  options: {
    questionCount?: number;
    replayLimit?: number | null;
    showQuestionText?: boolean | null;
    maxAnswerSubmissions?: number | null;
    maxAnswerDurationMs?: number | null;
    /** Optional per-position academic category; omit for a legacy bank. */
    questionTypes?: ReadonlyArray<string | null>;
    questionTexts?: ReadonlyArray<string>;
    /** Optional per-position published reference answer (Boolean key etc.). */
    referenceAnswers?: ReadonlyArray<string | null>;
    questionBankMode?: 'legacy' | 'categorized';
    /** Register server-owned synthetic provenance (default true for fixtures). */
    synthetic?: boolean;
    lecturerProfileId: string;
    unitTitle?: string;
    rubricKey?: string;
    rubricVersionNo?: number;
    rubricLabel?: string;
    sourceReference?: string;
    scoreMin?: string | null;
    scoreMax?: string | null;
    formulaKey?: string | null;
    approvedAt?: string | null;
    approvalReference?: string | null;
  },
): Promise<SealedActivityFixture> {
  const questionCount = options.questionCount ?? 7;
  const replayLimit = options.replayLimit ?? null;
  const showQuestionText = options.showQuestionText ?? false;
  const maxAnswerSubmissions = options.maxAnswerSubmissions ?? null;
  const maxAnswerDurationMs = options.maxAnswerDurationMs ?? null;
  const questionBankMode = options.questionBankMode ?? 'legacy';
  const suffix = randomSuffix();

  const unitSlug = `synthetic-act-unit-${suffix}`;
  const scenarioSlug = `act-scenario-${suffix}`;
  const unitTitle = options.unitTitle ?? `[SYNTHETIC] Activity Unit ${suffix}`;

  const [unit] = await sql`
    INSERT INTO app.learning_units (slug) VALUES (${unitSlug}) RETURNING id
  `;
  const [unitVersion] = await sql`
    INSERT INTO app.learning_unit_versions (unit_id, version_no, title, summary, objectives, materials)
    VALUES (
      ${unit.id},
      1,
      ${unitTitle},
      'Synthetic activity summary',
      '[{"key":"obj_1","text":"Respond politely to guest prompts"}]'::jsonb,
      '{"schemaVersion":1,"type":"doc","content":[]}'::jsonb
    )
    RETURNING id
  `;
  await sql`
    UPDATE app.learning_unit_versions SET sealed_at = now() WHERE id = ${unitVersion.id}
  `;
  await sql`
    UPDATE app.learning_units SET published_version_id = ${unitVersion.id} WHERE id = ${unit.id}
  `;

  const [scenario] = await sql`
    INSERT INTO app.scenarios (unit_id, slug) VALUES (${unit.id}, ${scenarioSlug}) RETURNING id
  `;
  const [scenarioVersion] = await sql`
    INSERT INTO app.scenario_versions (scenario_id, version_no, title, summary, context)
    VALUES (
      ${scenario.id},
      1,
      ${`[SYNTHETIC] Activity Scenario ${suffix}`},
      'Synthetic activity scenario',
      '{"publicContext":{"brief":"Answer the five spoken guest prompts."},"facts":[],"notes":null}'::jsonb
    )
    RETURNING id
  `;
  await sql`
    UPDATE app.scenario_versions SET sealed_at = now() WHERE id = ${scenarioVersion.id}
  `;
  await sql`
    UPDATE app.scenarios SET published_version_id = ${scenarioVersion.id} WHERE id = ${scenario.id}
  `;

  const [rubricVersion] = await sql`
    INSERT INTO app.rubric_versions
      (activity_type, rubric_key, version_no, label, source_reference,
       score_min, score_max, formula_key, approved_at, approval_reference)
    VALUES (
      'activity',
      ${options.rubricKey ?? `synthetic-act-rubric-${suffix}`},
      ${options.rubricVersionNo ?? 1},
      ${options.rubricLabel ?? '[SYNTHETIC] Activity Rubric'},
      ${
        options.sourceReference === undefined
          ? 'synthetic-activity-fixture'
          : options.sourceReference
      },
      ${options.scoreMin === undefined ? '0' : options.scoreMin},
      ${options.scoreMax === undefined ? '100' : options.scoreMax},
      ${
        options.formulaKey === undefined
          ? 'cefr-weighted-v1'
          : options.formulaKey
      },
      NULL,
      NULL
    )
    RETURNING id
  `;
  for (let i = 0; i < SUPPLIED_CEFR_CRITERIA.length; i += 1) {
    const criterion = SUPPLIED_CEFR_CRITERIA[i];
    await sql`
      INSERT INTO app.rubric_criteria (
        rubric_version_id, criterion_key, label, position, required, rating_min, rating_max, rating_step, weight
      )
      VALUES (${rubricVersion.id}, ${criterion.key}, ${criterion.label}, ${i + 1}, true, 1, 6, 1, ${criterion.weight})
    `;
  }
  await sql`
    UPDATE app.rubric_versions
       SET sealed_at = now(),
           approved_at = ${options.approvedAt ? new Date(options.approvedAt) : null},
           approval_reference = ${options.approvalReference ?? null}
     WHERE id = ${rubricVersion.id}
  `;

  const [aiBundle] = await sql`
    INSERT INTO app.ai_configuration_versions (
      activity_type, configuration_key, version_no, rubric_version_id, capabilities, config_digest
    )
    VALUES (
      'activity',
      ${`synthetic-act-ai-${suffix}`},
      1,
      ${rubricVersion.id},
      '{"speech_assessment":{"provider":"azure"},"evaluator":{"provider":"google"}}'::jsonb,
      ${'b'.repeat(64)}
    )
    RETURNING id
  `;
  await sql`
    UPDATE app.ai_configuration_versions SET sealed_at = now() WHERE id = ${aiBundle.id}
  `;

  const [activity] = await sql`
    INSERT INTO app.activity_configurations (scenario_id, activity_type, enabled)
    VALUES (${scenario.id}, 'activity', false)
    RETURNING id
  `;

  const [configVersion] = await sql`
    INSERT INTO app.activity_configuration_versions (
      configuration_id, version_no, activity_type, ai_configuration_version_id
    )
    VALUES (${activity.id}, 1, 'activity', ${aiBundle.id})
    RETURNING id
  `;

  await sql`
    INSERT INTO app.spoken_activity_configurations (
      configuration_version_id, replay_limit, show_question_text,
      max_answer_submissions, max_answer_duration_ms, question_bank_mode
    )
    VALUES (
      ${configVersion.id}, ${replayLimit}, ${showQuestionText},
      ${maxAnswerSubmissions}, ${maxAnswerDurationMs}, ${questionBankMode}
    )
  `;

  const storage = getAssetStorage();
  const questionKeys: string[] = [];
  const audioAssetIds: string[] = [];

  for (let i = 1; i <= questionCount; i += 1) {
    const objectKey = `synthetic/questions/${suffix}-q${i}.wav`;
    const wavBytes = new Uint8Array([
      82,
      73,
      70,
      70,
      0,
      0,
      0,
      0,
      87,
      65,
      86,
      69,
      i,
      1,
      2,
      3,
    ]);
    const stored = await storage.putGeneratedObject({
      objectKey,
      bytes: wavBytes,
      contentType: 'audio/wav',
    });

    const [asset] = await sql`
      INSERT INTO app.learning_assets (
        kind, object_key, content_type, byte_size, sha256, state,
        verified_at, source_digest, ai_configuration_version_id, generation_metadata,
        created_by, reviewed_by, reviewed_at
      )
      VALUES (
        'activity_question_audio',
        ${objectKey},
        'audio/wav',
        ${stored.byteSize},
        ${stored.sha256},
        'ready',
        now(),
        ${computeTtsSourceDigest({
          text:
            options.questionTexts?.[i - 1] ??
            `[SYNTHETIC] Question ${i}: How may I assist your table?`,
          kind: 'activity_question_audio',
        })},
        ${aiBundle.id},
        '{"provider":"mock","synthetic":true}'::jsonb,
        ${options.lecturerProfileId},
        ${options.lecturerProfileId},
        now()
      )
      RETURNING id
    `;
    audioAssetIds.push(asset.id);

    const [insertedQ] = await sql`
      INSERT INTO app.activity_questions (
        configuration_version_id, position, question_text, question_type,
        source_key, reference_answer, audio_asset_id, eligible
      )
      VALUES (
        ${configVersion.id},
        ${i},
        ${
          options.questionTexts?.[i - 1] ??
          `[SYNTHETIC] Question ${i}: How may I assist your table?`
        },
        ${options.questionTypes?.[i - 1] ?? null},
        ${`ACT-${suffix}-${i}`},
        ${options.referenceAnswers?.[i - 1] ?? null},
        ${asset.id},
        true
      )
      RETURNING question_key
    `;
    questionKeys.push(insertedQ.question_key);
  }

  if (questionCount >= 5) {
    await sql`
      UPDATE app.activity_configuration_versions SET sealed_at = now() WHERE id = ${configVersion.id}
    `;
    await sql`
      UPDATE app.activity_configurations
         SET enabled = true, published_version_id = ${configVersion.id}
       WHERE id = ${activity.id}
    `;
    if (options.synthetic !== false) {
      await registerSyntheticProvenance(createDatabaseFacade(sql), {
        activityType: 'activity',
        unitVersionId: unitVersion.id,
        scenarioVersionId: scenarioVersion.id,
        configurationVersionId: configVersion.id,
        aiConfigurationVersionId: aiBundle.id,
        rubricVersionId: rubricVersion.id,
        registeredBy: 'server:test-fixture',
      });
    }
  }

  return {
    unitId: unit.id,
    unitSlug,
    unitVersionId: unitVersion.id,
    scenarioId: scenario.id,
    scenarioSlug,
    scenarioVersionId: scenarioVersion.id,
    activityId: activity.id,
    configurationVersionId: configVersion.id,
    aiConfigurationVersionId: aiBundle.id,
    rubricVersionId: rubricVersion.id,
    questionKeys,
    audioAssetIds,
  };
}
