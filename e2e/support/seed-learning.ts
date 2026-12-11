import { createHash } from 'node:crypto';
import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../../tests/integration/helpers';

export const E2E_DEMO_STUDENT = {
  authUserId: 'usr_e2e_demo_student',
  slug: 'usr-e2edemostudent00000001',
  name: 'Alya Putri',
  email: 'e2e-demo-student@example.test',
} as const;

export interface DemoSessionSlugMap {
  zero: string;
  pending: string;
  failed: string;
  vocab: string;
  activity: string;
}

export const E2E_DEMO_SESSION_SLUGS = {
  zero: 'ses-e2edemozero00000000001',
  pending: 'ses-e2edemopending00000002',
  failed: 'ses-e2edemofailed000000003',
  vocab: 'ses-e2edemovocab0000000004',
  activity: 'ses-e2edemoactivity0000005',
  conversation: 'ses-e2edemoconversation006',
} as const;

const SUPPLIED_CEFR_CRITERIA = [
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

const RESERVATION_QUESTIONS = [
  'Could I book a table for four at seven this evening?',
  'Do you have quiet seating available near the garden window?',
  'Can the restaurant accommodate one vegetarian guest in our party?',
  'Would it be possible to hold the reservation under the name Carter?',
  'What time does the dining room stop taking evening reservations?',
] as const;

const MENU_VOCAB_ITEMS: ReadonlyArray<{
  text: string;
  kind: 'word' | 'phrase' | 'sentence';
}> = [
  { text: 'Appetizer', kind: 'word' },
  { text: 'Gluten-free option', kind: 'phrase' },
  {
    text: 'Tonight our chef recommends the grilled sea bass with lemon herb butter.',
    kind: 'sentence',
  },
];

interface SeedUnitSpec {
  slug: string;
  title: string;
  summary: string;
  objectives: Array<{ key: string; text: string }>;
  materialText: string;
  scenario: {
    slug: string;
    title: string;
    summary: string;
    objectives: Array<{ key: string; text: string }>;
    setting: string;
    studentRole: string;
    brief: string;
  };
}

const E2E_UNITS: readonly SeedUnitSpec[] = [
  {
    slug: 'telephone-courtesy',
    title: 'Telephone Courtesy',
    summary:
      'Answering calls warmly, capturing details accurately, and confirming reservations.',
    objectives: [
      {
        key: 'greet-warmly',
        text: 'Greet callers within three rings using standard hospitality etiquette.',
      },
      {
        key: 'confirm-booking',
        text: 'Read back reservation details clearly to prevent scheduling errors.',
      },
    ],
    materialText:
      'Synthetic telephone greeting and reservation confirmation guide for E2E verification.',
    scenario: {
      slug: 'reservation-call',
      title: 'Taking a Reservation by Phone',
      summary:
        'A guest calls to reserve a table for four and asks about seating availability.',
      objectives: [
        {
          key: 'capture-details',
          text: 'Capture party size, requested time, and guest name politely.',
        },
      ],
      setting: 'Hotel restaurant reception desk',
      studentRole: 'Host / Receptionist',
      brief:
        'Handle an incoming reservation call warmly and confirm all details.',
    },
  },
  {
    slug: 'menu-talk',
    title: 'Menu Talk',
    summary:
      'Explaining daily specials, ingredients, and dietary alternatives clearly.',
    objectives: [
      {
        key: 'describe-dish',
        text: 'Describe cooking style, key ingredients, and flavor profile naturally.',
      },
    ],
    materialText:
      'Synthetic menu explanation and culinary vocabulary guide for E2E verification.',
    scenario: {
      slug: 'menu-explanation',
      title: 'Explaining Daily Specials',
      summary:
        'A dining guest asks for today’s chef special and allergen-friendly options.',
      objectives: [
        {
          key: 'explain-special',
          text: 'Present two specials and clarify common allergens accurately.',
        },
      ],
      setting: 'Hotel fine-dining room',
      studentRole: 'Waiter / Server',
      brief: 'Recommend daily specials and address guest dietary questions.',
    },
  },
];

type Tx = Pick<SQL, 'unsafe'> &
  (<T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => Promise<T[]>);

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

async function ensureDemoStudentProfile(tx: Tx): Promise<string> {
  const existingProfile = await tx<{ id: string }>`
    SELECT id
      FROM app.user_profiles
     WHERE slug = ${E2E_DEMO_STUDENT.slug}
     LIMIT 1
  `;
  if (existingProfile.length > 0) {
    return existingProfile[0]!.id;
  }

  const existingUser = await tx<{ id: string }>`
    SELECT id
      FROM app.users
     WHERE email = ${E2E_DEMO_STUDENT.email}
     LIMIT 1
  `;
  const authUserId = existingUser[0]?.id ?? E2E_DEMO_STUDENT.authUserId;
  if (existingUser.length === 0) {
    await tx`
      INSERT INTO app.users (id, name, email, "emailVerified", "createdAt", "updatedAt")
      VALUES (
        ${authUserId},
        ${E2E_DEMO_STUDENT.name},
        ${E2E_DEMO_STUDENT.email},
        true,
        now(),
        now()
      )
    `;
  }

  const [profile] = await tx<{ id: string }>`
    INSERT INTO app.user_profiles (auth_user_id, slug, role, status, preferred_locale)
    VALUES (${authUserId}, ${E2E_DEMO_STUDENT.slug}, 'student', 'active', 'en')
    RETURNING id
  `;
  return profile!.id;
}

async function ensureRubricAndAiBundle(
  tx: Tx,
  activityType: 'conversation' | 'activity' | 'vocab_focus',
): Promise<{ rubricVersionId: string; aiConfigurationVersionId: string }> {
  const rubricKey = `e2e-${activityType}-rubric`;
  const existingRubric = await tx<{ id: string }>`
    SELECT id
      FROM app.rubric_versions
     WHERE activity_type = ${activityType}
       AND rubric_key = ${rubricKey}
       AND version_no = 1
     LIMIT 1
  `;

  let rubricVersionId: string;
  if (existingRubric.length > 0) {
    rubricVersionId = existingRubric[0]!.id;
  } else {
    const [rubric] = await tx<{ id: string }>`
      INSERT INTO app.rubric_versions (
        activity_type, rubric_key, version_no, label,
        score_min, score_max, formula_key, source_reference, approval_reference
      )
      VALUES (
        ${activityType},
        ${rubricKey},
        1,
        ${`E2E ${activityType} rubric`},
        0,
        100,
        'weighted_mean',
        ${`synthetic-e2e-${activityType}`},
        'E2E-SYNTHETIC-2026'
      )
      RETURNING id
    `;
    rubricVersionId = rubric!.id;

    for (let i = 0; i < SUPPLIED_CEFR_CRITERIA.length; i += 1) {
      const criterion = SUPPLIED_CEFR_CRITERIA[i]!;
      await tx`
        INSERT INTO app.rubric_criteria (
          rubric_version_id, criterion_key, label, position, required,
          rating_min, rating_max, rating_step, weight
        )
        VALUES (
          ${rubricVersionId},
          ${criterion.key},
          ${criterion.label},
          ${i + 1},
          true,
          1,
          6,
          1,
          ${criterion.weight}
        )
      `;
    }

    await tx`
      UPDATE app.rubric_versions
         SET approved_at = now(),
             sealed_at = now()
       WHERE id = ${rubricVersionId}
    `;
  }

  const aiConfigKey = `e2e-${activityType}-ai`;
  const existingAi = await tx<{ id: string }>`
    SELECT id
      FROM app.ai_configuration_versions
     WHERE activity_type = ${activityType}
       AND configuration_key = ${aiConfigKey}
       AND version_no = 1
     LIMIT 1
  `;
  if (existingAi.length > 0) {
    return { rubricVersionId, aiConfigurationVersionId: existingAi[0]!.id };
  }

  const capabilities =
    activityType === 'conversation'
      ? { live: { provider: 'mock' }, evaluator: { provider: 'mock' } }
      : activityType === 'activity'
        ? {
            speech_assessment: { provider: 'azure' },
            evaluator: { provider: 'google' },
          }
        : {
            speech_assessment: { provider: 'azure' },
            vocab_feedback: { provider: 'google' },
          };

  const [aiBundle] = await tx<{ id: string }>`
    INSERT INTO app.ai_configuration_versions (
      activity_type, configuration_key, version_no, rubric_version_id,
      capabilities, config_digest, sealed_at
    )
    VALUES (
      ${activityType},
      ${aiConfigKey},
      1,
      ${rubricVersionId},
      ${capabilities}::jsonb,
      ${sha256Hex(`e2e-${activityType}-ai-v1`)},
      now()
    )
    RETURNING id
  `;

  return { rubricVersionId, aiConfigurationVersionId: aiBundle!.id };
}

async function ensureReviewerProfileId(
  tx: Tx,
  fallbackId: string,
): Promise<string> {
  const lecturer = await tx<{ id: string }>`
    SELECT id
      FROM app.user_profiles
     WHERE role = 'lecturer'
     LIMIT 1
  `;
  return lecturer[0]?.id ?? fallbackId;
}

async function ensureReadyAudioAsset(
  tx: Tx,
  params: {
    objectKey: string;
    kind: 'activity_question_audio' | 'vocab_example_audio';
    aiConfigurationVersionId: string;
    reviewerProfileId: string;
  },
): Promise<string> {
  const existing = await tx<{ id: string; reviewed_at: Date | null }>`
    SELECT id, reviewed_at
      FROM app.learning_assets
     WHERE object_key = ${params.objectKey}
     LIMIT 1
  `;
  if (existing.length > 0) {
    if (!existing[0]!.reviewed_at) {
      await tx`
        UPDATE app.learning_assets
           SET reviewed_by = COALESCE(reviewed_by, ${params.reviewerProfileId}),
               reviewed_at = now()
         WHERE id = ${existing[0]!.id}
      `;
    }
    return existing[0]!.id;
  }

  const digest = sha256Hex(params.objectKey);
  const [asset] = await tx<{ id: string }>`
    INSERT INTO app.learning_assets (
      kind, object_key, content_type, byte_size, sha256, state,
      verified_at, source_digest, ai_configuration_version_id, generation_metadata,
      created_by, reviewed_by, reviewed_at
    )
    VALUES (
      ${params.kind},
      ${params.objectKey},
      'audio/wav',
      16,
      ${digest},
      'ready',
      now(),
      ${digest},
      ${params.aiConfigurationVersionId},
      '{"provider":"mock","synthetic":true}'::jsonb,
      ${params.reviewerProfileId},
      ${params.reviewerProfileId},
      now()
    )
    RETURNING id
  `;
  return asset!.id;
}

async function ensureConversationConfig(
  tx: Tx,
  scenarioId: string,
  aiConfigurationVersionId: string,
): Promise<string> {
  const existing = await tx<{ published_version_id: string | null }>`
    SELECT published_version_id
      FROM app.activity_configurations
     WHERE scenario_id = ${scenarioId}
       AND activity_type = 'conversation'
     LIMIT 1
  `;
  if (existing.length > 0 && existing[0]!.published_version_id) {
    return existing[0]!.published_version_id;
  }

  const [activity] = await tx<{ id: string }>`
    INSERT INTO app.activity_configurations (scenario_id, activity_type, enabled)
    VALUES (${scenarioId}, 'conversation', false)
    RETURNING id
  `;
  const [configVersion] = await tx<{ id: string }>`
    INSERT INTO app.activity_configuration_versions (
      configuration_id, version_no, activity_type, ai_configuration_version_id
    )
    VALUES (${activity!.id}, 1, 'conversation', ${aiConfigurationVersionId})
    RETURNING id
  `;
  await tx`
    INSERT INTO app.conversation_configurations (
      configuration_version_id, initiator, guest_profile, student_role,
      meaning, reference_dialogues, rules, simulation_facts,
      simulation_events, adaptive_prompts, objective_rules
    )
    VALUES (
      ${configVersion!.id},
      'student',
      ${{
        name: 'Virtual Guest',
        personality: ['polite'],
        preferences: ['window table'],
        requirements: [],
        brief: null,
      }}::jsonb,
      'Host / Receptionist',
      'Handle an incoming reservation call warmly and confirm all details.',
      ${[
        {
          speaker: 'guest',
          text: 'Good evening, I would like to book a table for four at seven.',
        },
      ]}::jsonb,
      ${[{ key: 'rule-1', text: 'Greet callers politely and read back booking details.' }]}::jsonb,
      ${{ seatingAvailable: true }}::jsonb,
      ${[]}::jsonb,
      ${[]}::jsonb,
      ${[{ objectiveKey: 'capture-details', rule: 'Confirm party size, time, and name', required: true }]}::jsonb
    )
  `;
  await tx`
    UPDATE app.activity_configuration_versions
       SET sealed_at = now()
     WHERE id = ${configVersion!.id}
  `;
  await tx`
    UPDATE app.activity_configurations
       SET enabled = true,
           published_version_id = ${configVersion!.id}
     WHERE id = ${activity!.id}
  `;
  return configVersion!.id;
}

async function ensureActivityConfig(
  tx: Tx,
  scenarioId: string,
  aiConfigurationVersionId: string,
  reviewerProfileId: string,
): Promise<{ configurationVersionId: string; questionIds: string[] }> {
  const existing = await tx<{ published_version_id: string | null }>`
    SELECT published_version_id
      FROM app.activity_configurations
     WHERE scenario_id = ${scenarioId}
       AND activity_type = 'activity'
     LIMIT 1
  `;
  if (existing.length > 0 && existing[0]!.published_version_id) {
    const configVersionId = existing[0]!.published_version_id;
    const questions = await tx<{ id: string }>`
      SELECT id
        FROM app.activity_questions
       WHERE configuration_version_id = ${configVersionId}
       ORDER BY position ASC
    `;
    return {
      configurationVersionId: configVersionId,
      questionIds: questions.map((row) => row.id),
    };
  }

  const [activity] = await tx<{ id: string }>`
    INSERT INTO app.activity_configurations (scenario_id, activity_type, enabled)
    VALUES (${scenarioId}, 'activity', false)
    RETURNING id
  `;
  const [configVersion] = await tx<{ id: string }>`
    INSERT INTO app.activity_configuration_versions (
      configuration_id, version_no, activity_type, ai_configuration_version_id
    )
    VALUES (${activity!.id}, 1, 'activity', ${aiConfigurationVersionId})
    RETURNING id
  `;
  await tx`
    INSERT INTO app.spoken_activity_configurations (
      configuration_version_id, replay_limit, show_question_text, max_answer_submissions
    )
    VALUES (${configVersion!.id}, NULL, NULL, NULL)
  `;

  const questionIds: string[] = [];
  for (let i = 0; i < RESERVATION_QUESTIONS.length; i += 1) {
    const position = i + 1;
    const assetId = await ensureReadyAudioAsset(tx, {
      objectKey: `synthetic/e2e/reservation-q${position}.wav`,
      kind: 'activity_question_audio',
      aiConfigurationVersionId,
      reviewerProfileId,
    });
    const [question] = await tx<{ id: string }>`
      INSERT INTO app.activity_questions (
        configuration_version_id, position, question_text, audio_asset_id, eligible
      )
      VALUES (
        ${configVersion!.id},
        ${position},
        ${RESERVATION_QUESTIONS[i]!},
        ${assetId},
        true
      )
      RETURNING id
    `;
    questionIds.push(question!.id);
  }

  await tx`
    UPDATE app.activity_configuration_versions
       SET sealed_at = now()
     WHERE id = ${configVersion!.id}
  `;
  await tx`
    UPDATE app.activity_configurations
       SET enabled = true,
           published_version_id = ${configVersion!.id}
     WHERE id = ${activity!.id}
  `;
  return { configurationVersionId: configVersion!.id, questionIds };
}

async function ensureVocabConfig(
  tx: Tx,
  scenarioId: string,
  aiConfigurationVersionId: string,
  reviewerProfileId: string,
): Promise<{ configurationVersionId: string; referenceIds: string[] }> {
  const existing = await tx<{ published_version_id: string | null }>`
    SELECT published_version_id
      FROM app.activity_configurations
     WHERE scenario_id = ${scenarioId}
       AND activity_type = 'vocab_focus'
     LIMIT 1
  `;
  if (existing.length > 0 && existing[0]!.published_version_id) {
    const configVersionId = existing[0]!.published_version_id;
    const refs = await tx<{ id: string }>`
      SELECT id
        FROM app.vocab_references
       WHERE configuration_version_id = ${configVersionId}
       ORDER BY position ASC
    `;
    return {
      configurationVersionId: configVersionId,
      referenceIds: refs.map((row) => row.id),
    };
  }

  const [activity] = await tx<{ id: string }>`
    INSERT INTO app.activity_configurations (scenario_id, activity_type, enabled)
    VALUES (${scenarioId}, 'vocab_focus', false)
    RETURNING id
  `;
  const [configVersion] = await tx<{ id: string }>`
    INSERT INTO app.activity_configuration_versions (
      configuration_id, version_no, activity_type, ai_configuration_version_id
    )
    VALUES (${activity!.id}, 1, 'vocab_focus', ${aiConfigurationVersionId})
    RETURNING id
  `;
  await tx`
    INSERT INTO app.vocab_configurations (
      configuration_version_id, item_count, minimum_score, max_academic_attempts, reference_audio_enabled
    )
    VALUES (${configVersion!.id}, 3, 80, 2, true)
  `;

  const referenceIds: string[] = [];
  for (let i = 0; i < MENU_VOCAB_ITEMS.length; i += 1) {
    const position = i + 1;
    const item = MENU_VOCAB_ITEMS[i]!;
    const assetId = await ensureReadyAudioAsset(tx, {
      objectKey: `synthetic/e2e/menu-vocab-v${position}.wav`,
      kind: 'vocab_example_audio',
      aiConfigurationVersionId,
      reviewerProfileId,
    });
    const [ref] = await tx<{ id: string }>`
      INSERT INTO app.vocab_references (
        configuration_version_id, position, reference_text, text_kind, audio_asset_id, eligible
      )
      VALUES (
        ${configVersion!.id},
        ${position},
        ${item.text},
        ${item.kind},
        ${assetId},
        true
      )
      RETURNING id
    `;
    referenceIds.push(ref!.id);
  }

  await tx`
    UPDATE app.activity_configuration_versions
       SET sealed_at = now()
     WHERE id = ${configVersion!.id}
  `;
  await tx`
    UPDATE app.activity_configurations
       SET enabled = true,
           published_version_id = ${configVersion!.id}
     WHERE id = ${activity!.id}
  `;
  return { configurationVersionId: configVersion!.id, referenceIds };
}

async function seedDemoPracticeSessions(
  tx: Tx,
  params: {
    studentId: string;
    slugs: DemoSessionSlugMap & { conversation?: string };
    reservation: {
      unitVersionId: string;
      scenarioVersionId: string;
      conversationConfigVersionId: string;
      conversationAiId: string;
      conversationRubricId: string;
      activityConfigVersionId: string;
      activityAiId: string;
      activityRubricId: string;
      questionIds: string[];
    };
    menu: {
      unitVersionId: string;
      scenarioVersionId: string;
      vocabConfigVersionId: string;
      vocabAiId: string;
      vocabRubricId: string;
      referenceIds: string[];
    };
  },
): Promise<void> {
  const allSlugs = Object.values(params.slugs).filter(
    (value): value is string => typeof value === 'string',
  );
  const existingSlugs = new Set(
    allSlugs.length === 0
      ? []
      : (
          await tx<{ slug: string }>`
            SELECT slug
              FROM app.practice_sessions
             WHERE slug = ANY(string_to_array(${allSlugs.join(',')}, ','))
          `
        ).map((r) => r.slug),
  );

  const insertTerminalSessionAndResult = async (spec: {
    slug: string;
    activityType: 'conversation' | 'vocab_focus';
    unitVersionId: string;
    scenarioVersionId: string;
    configVersionId: string;
    aiConfigVersionId: string;
    rubricVersionId: string;
    interactionStatus: 'finished' | 'failed';
    endReason: 'manual_finish' | 'technical_failure' | 'vocab_policy';
    assessmentStatus: 'completed' | 'pending' | 'failed' | 'withheld';
    finalScore: string | null;
    feedbackStatus: 'completed' | 'pending' | 'failed' | 'not_applicable';
    feedback: string | null;
    failureCode: string | null;
  }): Promise<string | null> => {
    if (existingSlugs.has(spec.slug)) {
      return null;
    }

    const [session] = await tx<{ id: string; ended_at: Date }>`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type, ai_configuration_version_id,
        creation_key, interaction_status, end_reason,
        started_at, last_activity_at, ended_at, created_at, updated_at, synthetic
      )
      VALUES (
        ${params.studentId},
        ${spec.slug},
        ${spec.unitVersionId},
        ${spec.scenarioVersionId},
        ${spec.configVersionId},
        ${spec.activityType},
        ${spec.aiConfigVersionId},
        ${`e2e-seed-${spec.slug}`},
        ${spec.interactionStatus},
        ${spec.endReason},
        now() - interval '9 minutes',
        now() - interval '2 minutes',
        now() - interval '1 minute',
        now() - interval '10 minutes',
        now() - interval '1 minute',
        true
      )
      RETURNING id, ended_at
    `;

    const terminalAssessment =
      spec.assessmentStatus === 'completed' ||
      spec.assessmentStatus === 'withheld' ||
      spec.assessmentStatus === 'failed';
    const terminalFeedback =
      spec.feedbackStatus === 'completed' ||
      spec.feedbackStatus === 'failed' ||
      spec.feedbackStatus === 'not_applicable';

    await tx`
      INSERT INTO app.assessment_results (
        session_id, rubric_version_id, ai_configuration_version_id,
        status, final_score, feedback_status, feedback,
        assessed_at, feedback_at, failure_code, score_schema_version
      )
      VALUES (
        ${session!.id},
        ${spec.rubricVersionId},
        ${spec.aiConfigVersionId},
        ${spec.assessmentStatus},
        ${spec.finalScore},
        ${spec.feedbackStatus},
        ${spec.feedback},
        ${terminalAssessment ? session!.ended_at : null},
        ${terminalFeedback ? session!.ended_at : null},
        ${spec.failureCode},
        1
      )
    `;

    return session!.id;
  };

  const convSpecs = [
    {
      slug: params.slugs.zero,
      interactionStatus: 'finished' as const,
      endReason: 'manual_finish' as const,
      assessmentStatus: 'completed' as const,
      finalScore: '0',
      feedbackStatus: 'not_applicable' as const,
      feedback: null,
      failureCode: null,
    },
    {
      slug: params.slugs.pending,
      interactionStatus: 'finished' as const,
      endReason: 'manual_finish' as const,
      assessmentStatus: 'pending' as const,
      finalScore: null,
      feedbackStatus: 'pending' as const,
      feedback: null,
      failureCode: null,
    },
    {
      slug: params.slugs.failed,
      interactionStatus: 'failed' as const,
      endReason: 'technical_failure' as const,
      assessmentStatus: 'failed' as const,
      finalScore: null,
      feedbackStatus: 'failed' as const,
      feedback: null,
      failureCode: 'SYNTHETIC_TECHNICAL_FAILURE',
    },
    ...(params.slugs.conversation
      ? [
          {
            slug: params.slugs.conversation,
            interactionStatus: 'finished' as const,
            endReason: 'manual_finish' as const,
            assessmentStatus: 'completed' as const,
            finalScore: '84',
            feedbackStatus: 'completed' as const,
            feedback: 'Clear polite greeting and reservation confirmation.',
            failureCode: null,
          },
        ]
      : []),
  ];

  for (const convSpec of convSpecs) {
    const sessionId = await insertTerminalSessionAndResult({
      ...convSpec,
      activityType: 'conversation',
      unitVersionId: params.reservation.unitVersionId,
      scenarioVersionId: params.reservation.scenarioVersionId,
      configVersionId: params.reservation.conversationConfigVersionId,
      aiConfigVersionId: params.reservation.conversationAiId,
      rubricVersionId: params.reservation.conversationRubricId,
    });
    if (sessionId) {
      await tx`
        INSERT INTO app.conversation_sessions (
          session_id, student_turn_count, interruption_count, resume_count
        )
        VALUES (${sessionId}, 2, 1, 0)
      `;
    }
  }

  if (!existingSlugs.has(params.slugs.activity)) {
    const [activitySession] = await tx<{ id: string }>`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type, ai_configuration_version_id,
        creation_key, interaction_status, created_at, updated_at, synthetic
      )
      VALUES (
        ${params.studentId},
        ${params.slugs.activity},
        ${params.reservation.unitVersionId},
        ${params.reservation.scenarioVersionId},
        ${params.reservation.activityConfigVersionId},
        'activity',
        ${params.reservation.activityAiId},
        ${`e2e-seed-${params.slugs.activity}`},
        'created',
        now() - interval '10 minutes',
        now() - interval '10 minutes',
        true
      )
      RETURNING id
    `;
    const activitySessionId = activitySession!.id;

    await tx`
      INSERT INTO app.activity_sessions (
        session_id, configuration_version_id, selection_completed_at
      )
      VALUES (
        ${activitySessionId},
        ${params.reservation.activityConfigVersionId},
        now() - interval '9 minutes'
      )
    `;

    for (let i = 0; i < params.reservation.questionIds.length; i += 1) {
      const position = i + 1;
      const questionId = params.reservation.questionIds[i]!;
      const [slot] = await tx<{ id: string }>`
        INSERT INTO app.activity_session_questions (
          session_id, configuration_version_id, question_id, position, played_count
        )
        VALUES (
          ${activitySessionId},
          ${params.reservation.activityConfigVersionId},
          ${questionId},
          ${position},
          1
        )
        RETURNING id
      `;
      await tx`
        INSERT INTO app.activity_answers (
          session_question_id, submission_key, submission_no, status,
          submitted_at, accepted_at, duration_ms
        )
        VALUES (
          ${slot!.id},
          ${`e2e-seed-ans-${position}`},
          1,
          'accepted',
          now() - interval '5 minutes',
          now() - interval '5 minutes',
          1500
        )
      `;
    }

    await tx`
      UPDATE app.practice_sessions
         SET interaction_status = 'finished',
             end_reason = 'all_answers',
             started_at = now() - interval '9 minutes',
             last_activity_at = now() - interval '2 minutes',
             ended_at = now() - interval '1 minute',
             state_revision = 1
       WHERE id = ${activitySessionId}
    `;

    await tx`
      INSERT INTO app.assessment_results (
        session_id, rubric_version_id, ai_configuration_version_id,
        status, final_score, feedback_status, feedback,
        assessed_at, feedback_at, failure_code, score_schema_version
      )
      VALUES (
        ${activitySessionId},
        ${params.reservation.activityRubricId},
        ${params.reservation.activityAiId},
        'pending',
        NULL,
        'pending',
        NULL,
        NULL,
        NULL,
        NULL,
        1
      )
    `;
  }

  const vocabSessionId = await insertTerminalSessionAndResult({
    slug: params.slugs.vocab,
    activityType: 'vocab_focus',
    unitVersionId: params.menu.unitVersionId,
    scenarioVersionId: params.menu.scenarioVersionId,
    configVersionId: params.menu.vocabConfigVersionId,
    aiConfigVersionId: params.menu.vocabAiId,
    rubricVersionId: params.menu.vocabRubricId,
    interactionStatus: 'finished',
    endReason: 'vocab_policy',
    assessmentStatus: 'withheld',
    finalScore: null,
    feedbackStatus: 'not_applicable',
    feedback: null,
    failureCode: null,
  });
  if (vocabSessionId) {
    await tx`
      INSERT INTO app.vocab_sessions (
        session_id, configuration_version_id, target_item_count
      )
      VALUES (
        ${vocabSessionId},
        ${params.menu.vocabConfigVersionId},
        ${params.menu.referenceIds.length}
      )
    `;
    for (let i = 0; i < params.menu.referenceIds.length; i += 1) {
      await tx`
        INSERT INTO app.vocab_session_items (
          session_id, configuration_version_id, reference_id, position,
          status, resolved_at
        )
        VALUES (
          ${vocabSessionId},
          ${params.menu.vocabConfigVersionId},
          ${params.menu.referenceIds[i]!},
          ${i + 1},
          'exhausted',
          now() - interval '2 minutes'
        )
      `;
    }
  }
}

/**
 * Seeds isolated synthetic demo sessions directly for a newly registered
 * E2E Student (`practice_sessions.student_id` is immutable once created).
 */
export async function seedDemoSessionsForStudent(
  studentEmail: string,
): Promise<DemoSessionSlugMap> {
  const tag = sha256Hex(studentEmail).slice(0, 14);
  const slugs: DemoSessionSlugMap = {
    zero: `ses-${tag}zero0001`,
    pending: `ses-${tag}pend0001`,
    failed: `ses-${tag}fail0001`,
    vocab: `ses-${tag}voca0001`,
    activity: `ses-${tag}acti0001`,
  };

  const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
  try {
    await sql.begin(async (tx) => {
      const [profile] = await tx<Array<{ id: string }>>`
        SELECT profile.id
          FROM app.user_profiles AS profile
          JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
         WHERE auth_user.email = ${studentEmail}
         LIMIT 1
      `;
      if (!profile) {
        throw new Error(
          `Cannot seed demo sessions: student profile not found for ${studentEmail}`,
        );
      }

      const convBundle = await ensureRubricAndAiBundle(tx, 'conversation');
      const actBundle = await ensureRubricAndAiBundle(tx, 'activity');
      const vocabBundle = await ensureRubricAndAiBundle(tx, 'vocab_focus');

      const [resScenario] = await tx<
        Array<{
          unit_version_id: string;
          scenario_id: string;
          scenario_version_id: string;
        }>
      >`
        SELECT u.published_version_id AS unit_version_id,
               s.id AS scenario_id,
               s.published_version_id AS scenario_version_id
          FROM app.learning_units u
          JOIN app.scenarios s ON s.unit_id = u.id
         WHERE u.slug = 'telephone-courtesy'
           AND s.slug = 'reservation-call'
         LIMIT 1
      `;
      const [menuScenario] = await tx<
        Array<{
          unit_version_id: string;
          scenario_id: string;
          scenario_version_id: string;
        }>
      >`
        SELECT u.published_version_id AS unit_version_id,
               s.id AS scenario_id,
               s.published_version_id AS scenario_version_id
          FROM app.learning_units u
          JOIN app.scenarios s ON s.unit_id = u.id
         WHERE u.slug = 'menu-talk'
           AND s.slug = 'menu-explanation'
         LIMIT 1
      `;
      if (!resScenario || !menuScenario) {
        throw new Error(
          'E2E catalog units must be seeded before seeding student demo sessions',
        );
      }

      const reviewerProfileId = await ensureReviewerProfileId(tx, profile.id);
      const convConfigId = await ensureConversationConfig(
        tx,
        resScenario.scenario_id,
        convBundle.aiConfigurationVersionId,
      );
      const actConfig = await ensureActivityConfig(
        tx,
        resScenario.scenario_id,
        actBundle.aiConfigurationVersionId,
        reviewerProfileId,
      );
      const vocabConfig = await ensureVocabConfig(
        tx,
        menuScenario.scenario_id,
        vocabBundle.aiConfigurationVersionId,
        reviewerProfileId,
      );

      await seedDemoPracticeSessions(tx, {
        studentId: profile.id,
        slugs,
        reservation: {
          unitVersionId: resScenario.unit_version_id,
          scenarioVersionId: resScenario.scenario_version_id,
          conversationConfigVersionId: convConfigId,
          conversationAiId: convBundle.aiConfigurationVersionId,
          conversationRubricId: convBundle.rubricVersionId,
          activityConfigVersionId: actConfig.configurationVersionId,
          activityAiId: actBundle.aiConfigurationVersionId,
          activityRubricId: actBundle.rubricVersionId,
          questionIds: actConfig.questionIds,
        },
        menu: {
          unitVersionId: menuScenario.unit_version_id,
          scenarioVersionId: menuScenario.scenario_version_id,
          vocabConfigVersionId: vocabConfig.configurationVersionId,
          vocabAiId: vocabBundle.aiConfigurationVersionId,
          vocabRubricId: vocabBundle.rubricVersionId,
          referenceIds: vocabConfig.referenceIds,
        },
      });
    });
    return slugs;
  } finally {
    await sql.close({ timeout: 1 });
  }
}

/**
 * Seeds published E2E catalog units, scenarios, sealed activity configs, and
 * synthetic demo sessions into the isolated E2E database (`iserve_e2e_test`).
 * Idempotent by slug so reruns stay clean.
 */
export async function seedE2eLearningFixtures(
  databaseUrl: string,
): Promise<void> {
  const sql = new SQL(databaseUrl, { max: 2 });
  try {
    await sql.begin(async (tx) => {
      const demoStudentId = await ensureDemoStudentProfile(tx);
      const reviewerProfileId = await ensureReviewerProfileId(
        tx,
        demoStudentId,
      );
      const convBundle = await ensureRubricAndAiBundle(tx, 'conversation');
      const actBundle = await ensureRubricAndAiBundle(tx, 'activity');
      const vocabBundle = await ensureRubricAndAiBundle(tx, 'vocab_focus');

      const unitMeta = new Map<
        string,
        {
          unitId: string;
          unitVersionId: string;
          scenarioId: string;
          scenarioVersionId: string;
        }
      >();

      for (const spec of E2E_UNITS) {
        let unitId: string;
        let unitVersionId: string;
        const existingUnit = await tx<
          Array<{
            id: string;
            published_version_id: string | null;
          }>
        >`
          SELECT id, published_version_id
            FROM app.learning_units
           WHERE slug = ${spec.slug}
           LIMIT 1
        `;

        if (existingUnit.length > 0 && existingUnit[0]!.published_version_id) {
          unitId = existingUnit[0]!.id;
          unitVersionId = existingUnit[0]!.published_version_id;
        } else {
          const [unit] = await tx<Array<{ id: string }>>`
            INSERT INTO app.learning_units (slug)
            VALUES (${spec.slug})
            RETURNING id
          `;
          unitId = unit!.id;
          const [unitVersion] = await tx<Array<{ id: string }>>`
            INSERT INTO app.learning_unit_versions
              (unit_id, version_no, sealed_at, title, summary, objectives, materials)
            VALUES (
              ${unitId},
              1,
              now(),
              ${spec.title},
              ${spec.summary},
              ${spec.objectives}::jsonb,
              ${{
                type: 'doc',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: spec.materialText }],
                  },
                ],
              }}::jsonb
            )
            RETURNING id
          `;
          unitVersionId = unitVersion!.id;
          await tx`
            UPDATE app.learning_units
               SET published_version_id = ${unitVersionId},
                   slug_locked_at = now()
             WHERE id = ${unitId}
          `;
        }

        let scenarioId: string;
        let scenarioVersionId: string;
        const existingScenario = await tx<
          Array<{
            id: string;
            published_version_id: string | null;
          }>
        >`
          SELECT id, published_version_id
            FROM app.scenarios
           WHERE unit_id = ${unitId}
             AND slug = ${spec.scenario.slug}
           LIMIT 1
        `;
        if (
          existingScenario.length > 0 &&
          existingScenario[0]!.published_version_id
        ) {
          scenarioId = existingScenario[0]!.id;
          scenarioVersionId = existingScenario[0]!.published_version_id;
        } else {
          const [scenario] = await tx<Array<{ id: string }>>`
            INSERT INTO app.scenarios (unit_id, slug)
            VALUES (${unitId}, ${spec.scenario.slug})
            RETURNING id
          `;
          scenarioId = scenario!.id;
          const [scenarioVersion] = await tx<Array<{ id: string }>>`
            INSERT INTO app.scenario_versions
              (scenario_id, version_no, sealed_at, title, summary, objectives, context, materials)
            VALUES (
              ${scenarioId},
              1,
              now(),
              ${spec.scenario.title},
              ${spec.scenario.summary},
              ${spec.scenario.objectives}::jsonb,
              ${{
                publicContext: {
                  setting: spec.scenario.setting,
                  studentRole: spec.scenario.studentRole,
                  brief: spec.scenario.brief,
                },
                facts: [],
                notes: null,
              }}::jsonb,
              ${null}
            )
            RETURNING id
          `;
          scenarioVersionId = scenarioVersion!.id;
          await tx`
            UPDATE app.scenarios
               SET published_version_id = ${scenarioVersionId},
                   slug_locked_at = now()
             WHERE id = ${scenarioId}
          `;
        }

        unitMeta.set(spec.slug, {
          unitId,
          unitVersionId,
          scenarioId,
          scenarioVersionId,
        });
      }

      const reservationMeta = unitMeta.get('telephone-courtesy')!;
      const menuMeta = unitMeta.get('menu-talk')!;

      const convConfigId = await ensureConversationConfig(
        tx,
        reservationMeta.scenarioId,
        convBundle.aiConfigurationVersionId,
      );
      const actConfig = await ensureActivityConfig(
        tx,
        reservationMeta.scenarioId,
        actBundle.aiConfigurationVersionId,
        reviewerProfileId,
      );
      const vocabConfig = await ensureVocabConfig(
        tx,
        menuMeta.scenarioId,
        vocabBundle.aiConfigurationVersionId,
        reviewerProfileId,
      );

      await seedDemoPracticeSessions(tx, {
        studentId: demoStudentId,
        slugs: E2E_DEMO_SESSION_SLUGS,
        reservation: {
          unitVersionId: reservationMeta.unitVersionId,
          scenarioVersionId: reservationMeta.scenarioVersionId,
          conversationConfigVersionId: convConfigId,
          conversationAiId: convBundle.aiConfigurationVersionId,
          conversationRubricId: convBundle.rubricVersionId,
          activityConfigVersionId: actConfig.configurationVersionId,
          activityAiId: actBundle.aiConfigurationVersionId,
          activityRubricId: actBundle.rubricVersionId,
          questionIds: actConfig.questionIds,
        },
        menu: {
          unitVersionId: menuMeta.unitVersionId,
          scenarioVersionId: menuMeta.scenarioVersionId,
          vocabConfigVersionId: vocabConfig.configurationVersionId,
          vocabAiId: vocabBundle.aiConfigurationVersionId,
          vocabRubricId: vocabBundle.rubricVersionId,
          referenceIds: vocabConfig.referenceIds,
        },
      });
    });
  } finally {
    await sql.close();
  }
}
