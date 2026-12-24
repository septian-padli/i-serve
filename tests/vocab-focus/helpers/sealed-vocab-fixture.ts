import type { SQL } from 'bun';
import { createDatabaseFacade } from '../../../src/infrastructure/database/client';
import { registerSyntheticProvenance } from '../../../src/features/conversation/synthetic-provenance';
import { getAssetStorage } from '../../../src/infrastructure/storage';
import { expectedVocabAudioSourceDigest } from '../../../src/features/learning-content/vocab-eligibility';
import { SUPPLIED_CEFR_CRITERIA } from '../../conversation/helpers/sealed-fixture';
import { randomSuffix } from '../../database/helpers';

export interface SealedVocabFixture {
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
  referenceKeys: string[];
  audioAssetIds: string[];
}

export async function createPublishedVocabFixture(
  sql: SQL,
  options: {
    referenceCount?: number;
    itemCount?: number | null;
    minimumScore?: string | null;
    maxAcademicAttempts?: number | null;
    referenceAudioEnabled?: boolean;
    withAudioAssets?: boolean;
    synthetic?: boolean;
    rubricApproved?: boolean;
    lecturerProfileId: string;
  },
): Promise<SealedVocabFixture> {
  const referenceCount = options.referenceCount ?? 4;
  const itemCount = options.itemCount === undefined ? 3 : options.itemCount;
  const minimumScore =
    options.minimumScore === undefined ? '80' : options.minimumScore;
  const maxAcademicAttempts =
    options.maxAcademicAttempts === undefined ? 2 : options.maxAcademicAttempts;
  const referenceAudioEnabled = options.referenceAudioEnabled ?? true;
  const withAudioAssets = options.withAudioAssets ?? true;
  const suffix = randomSuffix();
  const synthetic = options.synthetic ?? true;
  const unitSlug = `${synthetic ? 'synthetic' : 'real'}-voc-unit-${suffix}`;
  const scenarioSlug = `voc-scenario-${suffix}`;
  const unitTitle = synthetic
    ? `[SYNTHETIC] Vocab Unit ${suffix}`
    : `Vocab Unit ${suffix}`;

  const [unit] = await sql`
    INSERT INTO app.learning_units (slug) VALUES (${unitSlug}) RETURNING id
  `;
  const [unitVersion] = await sql`
    INSERT INTO app.learning_unit_versions (unit_id, version_no, title, summary, objectives, materials)
    VALUES (
      ${unit.id},
      1,
      ${unitTitle},
      'Synthetic vocab summary',
      '[{"key":"obj_1","text":"Pronounce key hospitality vocabulary"}]'::jsonb,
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
      ${`[SYNTHETIC] Vocab Scenario ${suffix}`},
      'Synthetic vocab scenario',
      '{"publicContext":{"brief":"Practice pronouncing the selected vocabulary items."},"facts":[],"notes":null}'::jsonb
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
    INSERT INTO app.rubric_versions (activity_type, rubric_key, version_no, label, source_reference)
    VALUES (
      'vocab_focus',
      ${`${synthetic ? 'synthetic' : 'real'}-voc-rubric-${suffix}`},
      1,
      ${synthetic ? '[SYNTHETIC] Vocab Rubric' : 'Vocab Rubric'},
      ${synthetic ? 'synthetic-vocab-fixture' : 'unapproved-vocab-rubric'}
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
  if (options.rubricApproved) {
    await sql`
      UPDATE app.rubric_versions
         SET score_min = 0,
             score_max = 100,
             formula_key = 'unapproved-vocab-formula',
             approval_reference = 'test-only-rubric-approval',
             approved_at = now(),
             sealed_at = now()
       WHERE id = ${rubricVersion.id}
    `;
  } else {
    await sql`
      UPDATE app.rubric_versions SET sealed_at = now() WHERE id = ${rubricVersion.id}
    `;
  }

  const [aiBundle] = await sql`
    INSERT INTO app.ai_configuration_versions (
      activity_type, configuration_key, version_no, rubric_version_id, capabilities, config_digest
    )
    VALUES (
      'vocab_focus',
      ${`synthetic-voc-ai-${suffix}`},
      1,
      ${rubricVersion.id},
      '{"speech_assessment":{"provider":"azure"},"vocab_feedback":{"provider":"google"}}'::jsonb,
      ${'c'.repeat(64)}
    )
    RETURNING id
  `;
  await sql`
    UPDATE app.ai_configuration_versions SET sealed_at = now() WHERE id = ${aiBundle.id}
  `;

  const [activity] = await sql`
    INSERT INTO app.activity_configurations (scenario_id, activity_type, enabled)
    VALUES (${scenario.id}, 'vocab_focus', false)
    RETURNING id
  `;

  const [configVersion] = await sql`
    INSERT INTO app.activity_configuration_versions (
      configuration_id, version_no, activity_type, ai_configuration_version_id
    )
    VALUES (${activity.id}, 1, 'vocab_focus', ${aiBundle.id})
    RETURNING id
  `;

  await sql`
    INSERT INTO app.vocab_configurations (
      configuration_version_id, item_count, minimum_score, max_academic_attempts, reference_audio_enabled
    )
    VALUES (${configVersion.id}, ${itemCount}, ${minimumScore}, ${maxAcademicAttempts}, ${referenceAudioEnabled})
  `;

  const storage = getAssetStorage();
  const referenceKeys: string[] = [];
  const audioAssetIds: string[] = [];
  const sampleTexts: Array<{
    text: string;
    kind: 'word' | 'phrase' | 'sentence';
  }> = [
    { text: 'Reservation', kind: 'word' },
    { text: 'Concierge desk', kind: 'phrase' },
    { text: 'Good evening, how may I assist your party?', kind: 'sentence' },
    { text: 'Check-in', kind: 'word' },
    { text: 'Complimentary breakfast', kind: 'phrase' },
  ];

  for (let i = 1; i <= referenceCount; i += 1) {
    const sample = sampleTexts[(i - 1) % sampleTexts.length];
    const referenceText = `[SYNTHETIC] ${sample.text} #${i}`;
    let audioAssetId: string | null = null;
    if (withAudioAssets) {
      const objectKey = `synthetic/vocab/${suffix}-v${i}.wav`;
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
        4,
        5,
        6,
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
          'vocab_example_audio',
          ${objectKey},
          'audio/wav',
          ${stored.byteSize},
          ${stored.sha256},
          'ready',
          now(),
          ${expectedVocabAudioSourceDigest(referenceText)},
          ${aiBundle.id},
          '{"provider":"mock","synthetic":true}'::jsonb,
          ${options.lecturerProfileId},
          ${options.lecturerProfileId},
          now()
        )
        RETURNING id
      `;
      audioAssetId = asset.id;
      audioAssetIds.push(asset.id);
    }

    const [insertedRef] = await sql`
      INSERT INTO app.vocab_references (
        configuration_version_id, position, reference_text, text_kind, audio_asset_id, eligible
      )
      VALUES (
        ${configVersion.id},
        ${i},
        ${referenceText},
        ${sample.kind},
        ${audioAssetId},
        true
      )
      RETURNING reference_key
    `;
    referenceKeys.push(insertedRef.reference_key);
  }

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
      activityType: 'vocab_focus',
      unitVersionId: unitVersion.id,
      scenarioVersionId: scenarioVersion.id,
      configurationVersionId: configVersion.id,
      aiConfigurationVersionId: aiBundle.id,
      rubricVersionId: rubricVersion.id,
      registeredBy: 'server:test-fixture',
    });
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
    referenceKeys,
    audioAssetIds,
  };
}
