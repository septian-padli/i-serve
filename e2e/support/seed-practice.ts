import { createHash } from 'node:crypto';
import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../../tests/integration/helpers';

type Db = SQL;

type ActivityType = 'conversation' | 'activity' | 'vocab_focus';

interface PracticeSeedTarget {
  unitSlug: string;
  scenarioSlug: string;
  scenarioId: string;
}

const CONVERSATION_QUESTIONS = [
  'Could I book a table for four at seven this evening?',
  'Is there a vegetarian option on the menu?',
  'Could we have a table by the window?',
  'Do you have a high chair for a toddler?',
  'What time does the kitchen close tonight?',
];

const VOCAB_REFERENCES = [
  { text: 'Today’s chef special', kind: 'phrase' as const },
  { text: 'Contains dairy and gluten', kind: 'phrase' as const },
  { text: 'Vegetarian option available', kind: 'phrase' as const },
];

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
const E2E_RUBRIC_CRITERIA = [
  {
    key: 'coherence',
    label: 'Overall Oral Production and Coherence',
    weight: '15',
  },
  { key: 'fluency', label: 'Fluency and Spontaneity', weight: '20' },
  {
    key: 'pronunciation',
    label: 'Pronunciation and Intelligibility',
    weight: '15',
  },
  { key: 'grammar', label: 'Grammatical Range and Accuracy', weight: '15' },
  {
    key: 'vocabulary',
    label: 'Vocabulary Range and Appropriateness',
    weight: '15',
  },
  {
    key: 'interaction',
    label: 'Interactional and Pragmatic Competence',
    weight: '20',
  },
] as const;
async function insertSyntheticRubricCriteria(
  db: Db,
  rubricId: string,
): Promise<void> {
  for (let index = 0; index < E2E_RUBRIC_CRITERIA.length; index += 1) {
    const criterion = E2E_RUBRIC_CRITERIA[index]!;
    await db`
      INSERT INTO app.rubric_criteria
        (rubric_version_id, criterion_key, label, position, required,
         rating_min, rating_max, rating_step, weight, descriptors)
      VALUES (
        ${rubricId}, ${criterion.key}, ${criterion.label}, ${index + 1}, true,
        1, 6, 1, ${criterion.weight}, ${{ synthetic: true }}::jsonb
      )
    `;
  }
}

async function ensureSyntheticRubric(
  db: Db,
  activityType: ActivityType,
): Promise<string> {
  const rubricKey = `e2e-synthetic-${activityType}-rubric`;
  const existing = await db`
    SELECT id, sealed_at
      FROM app.rubric_versions
     WHERE activity_type = ${activityType}
       AND rubric_key = ${rubricKey}
       AND version_no = 1
     LIMIT 1
  `;
  if (existing.length > 0) {
    const rubricId = existing[0]!.id as string;
    const [count] = (await db`
      SELECT count(*)::int AS count
        FROM app.rubric_criteria
       WHERE rubric_version_id = ${rubricId}
    `) as Array<{ count: number }>;
    if (count?.count === 0) {
      if (existing[0]!.sealed_at) {
        throw new Error(
          `E2E synthetic ${activityType} rubric is sealed without criteria; recreate the disposable E2E database`,
        );
      }
      await insertSyntheticRubricCriteria(db, rubricId);
    }
    if (!existing[0]!.sealed_at) {
      await db`
        UPDATE app.rubric_versions
           SET sealed_at = now()
         WHERE id = ${rubricId}
      `;
    }
    return rubricId;
  }

  const [rubric] = await db`
    INSERT INTO app.rubric_versions
      (activity_type, rubric_key, version_no, label, source_reference,
       score_min, score_max, formula_key)
    VALUES (
      ${activityType},
      ${rubricKey},
      1,
      ${`[SYNTHETIC] E2E ${activityType} rubric`},
      'synthetic-e2e-default',
      ${activityType === 'vocab_focus' ? null : '0'},
      ${activityType === 'vocab_focus' ? null : '100'},
      ${activityType === 'vocab_focus' ? null : 'cefr-weighted-v1'}
    )
    RETURNING id
  `;
  const rubricId = rubric!.id as string;
  await insertSyntheticRubricCriteria(db, rubricId);
  await db`
    UPDATE app.rubric_versions
       SET sealed_at = now()
     WHERE id = ${rubricId}
  `;
  return rubricId;
}

async function ensureSyntheticAiBundle(
  db: Db,
  activityType: ActivityType,
): Promise<string> {
  const rubricId = await ensureSyntheticRubric(db, activityType);
  const configurationKey = `e2e-synthetic-${activityType}-ai`;
  const existing = await db`
    SELECT id
      FROM app.ai_configuration_versions
     WHERE activity_type = ${activityType}
       AND configuration_key = ${configurationKey}
       AND version_no = 1
     LIMIT 1
  `;
  if (existing.length > 0) {
    return existing[0]!.id as string;
  }

  const [bundle] = await db`
    INSERT INTO app.ai_configuration_versions
      (activity_type, configuration_key, version_no, rubric_version_id,
       capabilities, config_digest, sealed_at)
    VALUES (
      ${activityType},
      ${configurationKey},
      1,
      ${rubricId},
      ${{ schemaVersion: 1, synthetic: true }}::jsonb,
      ${digest(`e2e-ai-${activityType}`)},
      now()
    )
    RETURNING id
  `;
  return bundle!.id as string;
}

async function ensureActivityConfiguration(
  db: Db,
  scenarioId: string,
  activityType: ActivityType,
): Promise<{ configurationId: string } | null> {
  const existing = await db`
    SELECT id, published_version_id
      FROM app.activity_configurations
     WHERE scenario_id = ${scenarioId}
       AND activity_type = ${activityType}
     LIMIT 1
  `;
  if (existing.length > 0 && existing[0]!.published_version_id) {
    return null;
  }
  if (existing.length > 0) {
    return { configurationId: existing[0]!.id as string };
  }

  const [configuration] = await db`
    INSERT INTO app.activity_configurations (scenario_id, activity_type)
    VALUES (${scenarioId}, ${activityType})
    RETURNING id
  `;
  return { configurationId: configuration!.id as string };
}

async function publishConfiguration(
  db: Db,
  configurationId: string,
  versionId: string,
): Promise<void> {
  await db`
    UPDATE app.activity_configuration_versions
       SET sealed_at = now()
     WHERE id = ${versionId}
  `;
  await db`
    UPDATE app.activity_configurations
       SET enabled = true,
           published_version_id = ${versionId}
     WHERE id = ${configurationId}
  `;
}

async function seedConversation(
  db: Db,
  target: PracticeSeedTarget,
): Promise<void> {
  const configuration = await ensureActivityConfiguration(
    db,
    target.scenarioId,
    'conversation',
  );
  if (!configuration) return;

  const aiConfigurationVersionId = await ensureSyntheticAiBundle(
    db,
    'conversation',
  );
  const [version] = await db`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (
      ${configuration.configurationId},
      1,
      'conversation',
      ${aiConfigurationVersionId}
    )
    RETURNING id
  `;

  await db`
    INSERT INTO app.conversation_configurations
      (configuration_version_id, initiator, guest_profile, student_role,
       meaning, reference_dialogues, rules, simulation_facts,
       simulation_events, adaptive_prompts, objective_rules)
    VALUES (
      ${version!.id},
      'ai',
      ${{
        name: 'Synthetic Guest',
        personality: ['polite'],
        preferences: ['window table'],
        requirements: ['vegetarian'],
        brief: null,
      }}::jsonb,
      'Host / Receptionist',
      'Handle an incoming reservation call and confirm the booking details.',
      ${[
        {
          speaker: 'guest',
          text: 'Hello, I would like to reserve a table for four this evening.',
        },
      ]}::jsonb,
      ${[{ key: 'be-polite', text: 'Greet and confirm politely.' }]}::jsonb,
      ${{
        tableAvailable: true,
        reservation_details: 'Party size, time, and guest name captured',
      }}::jsonb,
      ${[
        {
          key: 'reservation_confirmed',
          trigger: 'The host captures and confirms the reservation details',
          outcomes: [
            {
              key: 'details_confirmed',
              description: 'Reservation details confirmed',
              factKeys: ['reservation_details'],
            },
          ],
        },
        {
          key: 'reservation_changed',
          trigger: 'The caller changes the reservation details',
          outcomes: [
            {
              key: 'details_changed',
              description: 'Reservation details changed',
              factKeys: ['reservation_details'],
              invalidatesFactKeys: ['reservation_details'],
            },
          ],
        },
        {
          key: 'reservation_reconfirmed',
          trigger: 'The host reconfirms the changed reservation details',
          requiresEventKeys: ['reservation_changed'],
          outcomes: [
            {
              key: 'details_reconfirmed',
              description: 'Changed reservation details reconfirmed',
              factKeys: ['reservation_details'],
            },
          ],
        },
      ]}::jsonb,
      ${[]}::jsonb,
      ${[
        {
          objectiveKey: 'capture-details',
          rule: 'Capture party size, time, and guest name.',
          required: true,
          verifiedFactKeys: ['reservation_details'],
        },
        {
          objectiveKey: 'close-call',
          rule: 'Thank the caller and close the call professionally.',
          required: true,
          closing: true,
        },
      ]}::jsonb
    )
  `;

  await publishConfiguration(db, configuration.configurationId, version!.id);
}

async function seedActivity(db: Db, target: PracticeSeedTarget): Promise<void> {
  const configuration = await ensureActivityConfiguration(
    db,
    target.scenarioId,
    'activity',
  );
  if (!configuration) return;

  const aiConfigurationVersionId = await ensureSyntheticAiBundle(
    db,
    'activity',
  );
  const [version] = await db`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (
      ${configuration.configurationId},
      1,
      'activity',
      ${aiConfigurationVersionId}
    )
    RETURNING id
  `;

  await db`
    INSERT INTO app.spoken_activity_configurations
      (configuration_version_id, replay_limit, show_question_text,
       max_answer_submissions)
    VALUES (${version!.id}, 2, false, 3)
  `;

  const [lecturer] = await db`
    SELECT id
      FROM app.user_profiles
     WHERE role = 'lecturer'
     ORDER BY created_at
     LIMIT 1
  `;
  if (!lecturer) {
    throw new Error('E2E activity audio needs a bootstrap Lecturer profile');
  }

  for (const [index, questionText] of CONVERSATION_QUESTIONS.entries()) {
    const position = index + 1;
    const objectKey = `e2e/activity/${target.unitSlug}/${target.scenarioSlug}/q${position}.mp3`;
    const contentDigest = digest(objectKey);
    const [asset] = await db`
      INSERT INTO app.learning_assets
        (object_key, kind, content_type, byte_size, sha256, state,
         verified_at, source_digest, ai_configuration_version_id,
         generation_metadata, reviewed_at, reviewed_by)
      VALUES (
        ${objectKey},
        'activity_question_audio',
        'audio/mpeg',
        1,
        ${contentDigest},
        'ready',
        now(),
        ${contentDigest},
        ${aiConfigurationVersionId},
        ${{ provider: 'synthetic-e2e' }}::jsonb,
        now(),
        ${lecturer.id}
      )
      RETURNING id
    `;

    await db`
      INSERT INTO app.activity_questions
        (configuration_version_id, question_text, reference_answer,
         expected_points, eligible, position, audio_asset_id)
      VALUES (
        ${version!.id},
        ${questionText},
        ${'Synthetic reference answer.'},
        ${[]}::jsonb,
        true,
        ${position},
        ${asset!.id}
      )
    `;
  }

  await publishConfiguration(db, configuration.configurationId, version!.id);
}

async function ensureActivityConfigurationRow(
  db: Db,
  scenarioId: string,
  activityType: ActivityType,
): Promise<string> {
  const existing = await db`
    SELECT id
      FROM app.activity_configurations
     WHERE scenario_id = ${scenarioId}
       AND activity_type = ${activityType}
     LIMIT 1
  `;
  if (existing.length > 0) return existing[0]!.id as string;
  const [created] = await db`
    INSERT INTO app.activity_configurations (scenario_id, activity_type)
    VALUES (${scenarioId}, ${activityType})
    RETURNING id
  `;
  return created!.id as string;
}

async function seedCategorizedActivityDraft(
  db: Db,
  target: PracticeSeedTarget,
): Promise<void> {
  const configurationId = await ensureActivityConfigurationRow(
    db,
    target.scenarioId,
    'activity',
  );
  await db`
    UPDATE app.activity_configurations
       SET enabled = true
     WHERE id = ${configurationId}
  `;
  const drafts = (await db`
    SELECT id
      FROM app.activity_configuration_versions
     WHERE configuration_id = ${configurationId}
       AND sealed_at IS NULL
  `) as Array<{ id: string }>;
  for (const draft of drafts) {
    await db`
      DELETE FROM app.activity_questions
       WHERE configuration_version_id = ${draft.id}
    `;
    await db`
      DELETE FROM app.spoken_activity_configurations
       WHERE configuration_version_id = ${draft.id}
    `;
    await db`
      DELETE FROM app.activity_configuration_versions
       WHERE id = ${draft.id}
    `;
  }
  const [latest] = (await db`
    SELECT COALESCE(max(version_no), 0)::int AS version_no
      FROM app.activity_configuration_versions
     WHERE configuration_id = ${configurationId}
  `) as Array<{ version_no: number }>;
  const versionNo = (latest?.version_no ?? 0) + 1;
  const aiConfigurationVersionId = await ensureSyntheticAiBundle(
    db,
    'activity',
  );
  const [version] = await db`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (
      ${configurationId},
      ${versionNo},
      'activity',
      ${aiConfigurationVersionId}
    )
    RETURNING id
  `;
  const versionId = version!.id as string;
  await db`
    INSERT INTO app.spoken_activity_configurations
      (configuration_version_id, replay_limit, show_question_text,
       max_answer_submissions, max_answer_duration_ms, question_bank_mode)
    VALUES (${versionId}, null, null, null, null, 'categorized')
  `;
  const categories = [
    'true_false',
    'true_false',
    'short_answer',
    'short_answer',
    'sentence_completion',
    'sentence_completion',
    'case_study',
    'case_study',
  ] as const;
  for (const [index, category] of categories.entries()) {
    await db`
      INSERT INTO app.activity_questions (
        configuration_version_id, position, question_text, question_type,
        source_key, eligible
      )
      VALUES (
        ${versionId},
        ${index + 1},
        ${`[SYNTHETIC] E2E ${category} question ${index + 1}`},
        ${category},
        ${`E2E-B04-${versionNo}-${index + 1}`},
        true
      )
    `;
  }
}

async function seedVocabFocusB05Draft(
  db: Db,
  target: PracticeSeedTarget,
): Promise<void> {
  const configurationId = await ensureActivityConfigurationRow(
    db,
    target.scenarioId,
    'vocab_focus',
  );
  await db`
    UPDATE app.activity_configurations
       SET enabled = true
     WHERE id = ${configurationId}
  `;
  const drafts = (await db`
    SELECT id
      FROM app.activity_configuration_versions
     WHERE configuration_id = ${configurationId}
       AND sealed_at IS NULL
  `) as Array<{ id: string }>;
  for (const draft of drafts) {
    await db`
      DELETE FROM app.vocab_references
       WHERE configuration_version_id = ${draft.id}
    `;
    await db`
      DELETE FROM app.vocab_configurations
       WHERE configuration_version_id = ${draft.id}
    `;
    await db`
      DELETE FROM app.activity_configuration_versions
       WHERE id = ${draft.id}
    `;
  }
  const [latest] = (await db`
    SELECT version_no
      FROM app.activity_configuration_versions
     WHERE configuration_id = ${configurationId}
     ORDER BY version_no DESC
     LIMIT 1
  `) as Array<{ version_no: number }>;
  const aiConfigurationVersionId = await ensureSyntheticAiBundle(
    db,
    'vocab_focus',
  );
  const [version] = await db`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (
      ${configurationId},
      ${(latest?.version_no ?? 0) + 1},
      'vocab_focus',
      ${aiConfigurationVersionId}
    )
    RETURNING id
  `;
  await db`
    INSERT INTO app.vocab_configurations
      (configuration_version_id, item_count, minimum_score,
       max_academic_attempts, reference_audio_enabled,
       reference_audio_replay_limit)
    VALUES (${version!.id}, ${null}, ${null}, ${null}, ${null}, ${null})
  `;
  const references = [
    {
      text: '[SYNTHETIC] [E2E-TECH] Please confirm the reservation.',
      kind: 'sentence' as const,
    },
    {
      text: '[SYNTHETIC] [E2E-EXHAUST] Could we have a table by the window?',
      kind: 'sentence' as const,
    },
    {
      text: "[SYNTHETIC] [E2E-PASS] Today's chef special",
      kind: 'phrase' as const,
    },
    {
      text: '[SYNTHETIC] [E2E-PASS] Contains dairy and gluten',
      kind: 'phrase' as const,
    },
    {
      text: '[SYNTHETIC] [E2E-PASS] Vegetarian option available',
      kind: 'phrase' as const,
    },
    {
      text: '[SYNTHETIC] [E2E-PASS] Complimentary breakfast',
      kind: 'phrase' as const,
    },
  ];
  for (const [index, reference] of references.entries()) {
    await db`
      INSERT INTO app.vocab_references
        (configuration_version_id, reference_text, text_kind, eligible, position)
      VALUES (
        ${version!.id},
        ${reference.text},
        ${reference.kind},
        true,
        ${index + 1}
      )
    `;
  }
}
async function seedVocabFocus(
  db: Db,
  target: PracticeSeedTarget,
): Promise<void> {
  const configuration = await ensureActivityConfiguration(
    db,
    target.scenarioId,
    'vocab_focus',
  );
  if (!configuration) return;

  const aiConfigurationVersionId = await ensureSyntheticAiBundle(
    db,
    'vocab_focus',
  );
  const [version] = await db`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (
      ${configuration.configurationId},
      1,
      'vocab_focus',
      ${aiConfigurationVersionId}
    )
    RETURNING id
  `;

  await db`
    INSERT INTO app.vocab_configurations
      (configuration_version_id, item_count, reference_audio_enabled)
    VALUES (${version!.id}, ${null}, false)
  `;

  for (const [index, reference] of VOCAB_REFERENCES.entries()) {
    await db`
      INSERT INTO app.vocab_references
        (configuration_version_id, reference_text, text_kind, eligible, position)
      VALUES (
        ${version!.id},
        ${reference.text},
        ${reference.kind},
        true,
        ${index + 1}
      )
    `;
  }

  await publishConfiguration(db, configuration.configurationId, version!.id);
}

/**
 * Registers trusted server-owned synthetic provenance for every published
 * activity configuration seeded for a scenario. Draft-only configurations are
 * intentionally skipped.
 */
export async function withE2eDatabase<T>(
  fn: (db: SQL) => Promise<T>,
): Promise<T> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
  try {
    return await fn(sql);
  } finally {
    await sql.close();
  }
}
/**
 * Binds a sealed server-created AI bundle to the unsealed draft configuration
 * for a QA-created unit/scenario/activity so publication readiness can pass
 * without cloning a private production bundle.
 */
export async function bindDraftE2eAiBundle(
  db: Db,
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
): Promise<void> {
  const aiConfigurationVersionId = await ensureSyntheticAiBundle(
    db,
    activityType,
  );
  const rows = await db`
    UPDATE app.activity_configuration_versions acv
       SET ai_configuration_version_id = ${aiConfigurationVersionId}
      FROM app.activity_configurations ac
      JOIN app.scenarios sc ON sc.id = ac.scenario_id
      JOIN app.learning_units lu ON lu.id = sc.unit_id
     WHERE acv.configuration_id = ac.id
       AND lu.slug = ${unitSlug}
       AND sc.slug = ${scenarioSlug}
       AND ac.activity_type = ${activityType}
       AND acv.sealed_at IS NULL
    RETURNING acv.id
  `;
  if (rows.length === 0) {
    throw new Error(
      `No unsealed ${activityType} configuration draft found for ${unitSlug}/${scenarioSlug}`,
    );
  }
}
export async function registerPublishedE2eProvenance(
  db: Db,
  unitSlug: string,
  scenarioSlug: string,
): Promise<void> {
  const [parent] = await db`
    SELECT sc.id AS scenario_id,
           lu.published_version_id AS unit_version_id,
           sc.published_version_id AS scenario_version_id
      FROM app.scenarios sc
      JOIN app.learning_units lu ON lu.id = sc.unit_id
     WHERE lu.slug = ${unitSlug}
       AND sc.slug = ${scenarioSlug}
     LIMIT 1
  `;
  if (!parent?.unit_version_id || !parent.scenario_version_id) return;
  const rows = await db`
    SELECT acv.id AS configuration_version_id,
           acv.activity_type,
           acv.ai_configuration_version_id,
           aiv.rubric_version_id
      FROM app.activity_configuration_versions acv
      JOIN app.activity_configurations ac ON ac.id = acv.configuration_id
      JOIN app.ai_configuration_versions aiv
        ON aiv.id = acv.ai_configuration_version_id
     WHERE ac.scenario_id = ${parent.scenario_id}
       AND ac.published_version_id = acv.id
  `;
  for (const row of rows) {
    await db`
      INSERT INTO app.synthetic_provenance (
        activity_type, unit_version_id, scenario_version_id,
        configuration_version_id, ai_configuration_version_id, rubric_version_id,
        bundle_digest, registration_source, registered_by
      )
      VALUES (
        ${row.activity_type}, ${parent.unit_version_id},
        ${parent.scenario_version_id}, ${row.configuration_version_id},
        ${row.ai_configuration_version_id}, ${row.rubric_version_id},
        NULL, 'trusted_fixture_registration', 'server:e2e-seed'
      )
      ON CONFLICT DO NOTHING
    `;
  }
}
/**
 * Seeds playable E2E activity configurations for the units created by
 * `seedE2eLearningFixtures`. Scenario coverage is intentionally asymmetric so
 * the honest-unavailable cases stay testable:
 * - telephone-courtesy/reservation-call: conversation + activity
 * - menu-talk/menu-explanation: vocab focus
 */
export async function seedE2ePracticeConfigurations(
  db: Db,
  target: PracticeSeedTarget,
): Promise<void> {
  if (
    target.unitSlug === 'telephone-courtesy' &&
    target.scenarioSlug === 'reservation-call'
  ) {
    await seedConversation(db, target);
    await seedActivity(db, target);
    await registerPublishedE2eProvenance(
      db,
      target.unitSlug,
      target.scenarioSlug,
    );
    return;
  }
  if (
    target.unitSlug === 'menu-talk' &&
    target.scenarioSlug === 'menu-explanation'
  ) {
    await seedVocabFocus(db, target);
  }
  if (
    target.unitSlug === 'catch-the-point' &&
    target.scenarioSlug === 'categorized-activity'
  ) {
    await seedConversation(db, target);
    await seedCategorizedActivityDraft(db, target);
  }
  if (
    target.unitSlug === 'vocab-focus-b05' &&
    target.scenarioSlug === 'vocab-learning'
  ) {
    await seedVocabFocusB05Draft(db, target);
  }
  await registerPublishedE2eProvenance(
    db,
    target.unitSlug,
    target.scenarioSlug,
  );
}
