import type { SQL } from 'bun';
import { createDatabaseFacade } from '../../../src/infrastructure/database/client';
import { registerSyntheticProvenance } from '../../../src/features/conversation/synthetic-provenance';
import { randomSuffix } from '../../database/helpers';

export const SUPPLIED_CEFR_CRITERIA = [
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

export interface SealedConversationFixture {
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
  criterionIds: Record<string, string>;
}

/**
 * Seeds a complete published & sealed Conversation closure (`unit -> scenario ->
 * conversation config -> AI bundle -> 6-criterion rubric`). Synthetic fixtures
 * carry explicit `[SYNTHETIC]` markers; non-synthetic fixtures are used only to
 * test that privacy/academic policy gates fail closed.
 */
export async function createPublishedConversationFixture(
  sql: SQL,
  options: {
    synthetic?: boolean;
    enabled?: boolean;
    publishUnit?: boolean;
    initiator?: 'ai' | 'student';
    inactivityLimitMs?: number | null;
    maxDurationMs?: number | null;
    simulationFacts?: Record<string, unknown>;
    simulationEvents?: unknown[];
    objectiveRules?: Array<{
      objectiveKey: string;
      rule: string;
      required: boolean;
      closing?: boolean;
      verifiedFactKeys?: string[];
    }>;
    /** Test-only approval marker for isolated non-synthetic gate fixtures. */
    approvedAt?: string;
    approvalReference?: string;
  } = {},
): Promise<SealedConversationFixture> {
  const synthetic = options.synthetic ?? true;
  const enabled = options.enabled ?? true;
  const publishUnit = options.publishUnit ?? true;
  const initiator = options.initiator ?? 'ai';
  const inactivityLimitMs = options.inactivityLimitMs ?? null;
  const maxDurationMs = options.maxDurationMs ?? null;
  const simulationFacts = options.simulationFacts ?? { tableAvailable: true };
  const simulationEvents = options.simulationEvents ?? [];
  const objectiveRules = options.objectiveRules ?? [
    { objectiveKey: 'greet', rule: 'Greet guest', required: true },
  ];
  const suffix = randomSuffix();

  const unitSlug = synthetic
    ? `synthetic-unit-${suffix}`
    : `unapproved-unit-${suffix}`;
  const scenarioSlug = `scenario-${suffix}`;
  const unitTitle = synthetic
    ? `[SYNTHETIC] Unit ${suffix}`
    : `Unapproved Unit ${suffix}`;
  const sourceRef = synthetic ? 'synthetic-conversation-fixture' : null;

  const [unit] = await sql`
    INSERT INTO app.learning_units (slug) VALUES (${unitSlug}) RETURNING id
  `;
  const [unitVersion] = await sql`
    INSERT INTO app.learning_unit_versions
      (unit_id, version_no, sealed_at, title, summary, objectives, materials)
    VALUES (
      ${unit.id}, 1, now(), ${unitTitle},
      'Fixture unit for conversation API integration tests.',
      ${[{ key: 'u-obj-1', text: 'Handle greeting and reservation.' }]}::jsonb,
      ${{ schemaVersion: 1, type: 'doc', content: [] }}::jsonb
    )
    RETURNING id
  `;
  if (publishUnit) {
    await sql`
      UPDATE app.learning_units
         SET published_version_id = ${unitVersion.id},
             slug_locked_at = now()
       WHERE id = ${unit.id}
    `;
  }

  const [scenario] = await sql`
    INSERT INTO app.scenarios (unit_id, slug)
    VALUES (${unit.id}, ${scenarioSlug})
    RETURNING id
  `;
  const [scenarioVersion] = await sql`
    INSERT INTO app.scenario_versions
      (scenario_id, version_no, sealed_at, title, summary, objectives, context)
    VALUES (
      ${scenario.id}, 1, now(), ${`[SYNTHETIC] Scenario ${suffix}`},
      'Fixture scenario context.',
      ${[{ key: 'greet', text: 'Greet the guest politely.' }]}::jsonb,
      ${{
        schemaVersion: 1,
        roles: { student: 'waiter', guest: 'synthetic guest' },
        facts: { hiddenNote: 'PRIVATE_SCENARIO_FACT_DO_NOT_LEAK' },
      }}::jsonb
    )
    RETURNING id
  `;
  await sql`
    UPDATE app.scenarios
       SET published_version_id = ${scenarioVersion.id},
           slug_locked_at = now()
     WHERE id = ${scenario.id}
  `;

  // Insert rubric + 6 criteria BEFORE sealing the rubric version.
  const [rubric] = await sql`
    INSERT INTO app.rubric_versions
      (activity_type, rubric_key, version_no, label, source_reference,
       score_min, score_max, formula_key)
    VALUES (
      'conversation',
      ${`conv-rubric-${suffix}`},
      1,
      ${synthetic ? '[SYNTHETIC] Conversation Rubric' : 'Unapproved Rubric'},
      ${sourceRef},
      '0',
      '100',
      'cefr-weighted-v1'
    )
    RETURNING id
  `;

  const criterionIds: Record<string, string> = {};
  for (let index = 0; index < SUPPLIED_CEFR_CRITERIA.length; index += 1) {
    const item = SUPPLIED_CEFR_CRITERIA[index];
    const [criterion] = await sql`
      INSERT INTO app.rubric_criteria
        (rubric_version_id, criterion_key, label, position, required,
         rating_min, rating_max, rating_step, weight, descriptors)
      VALUES (
        ${rubric.id}, ${item.key}, ${item.label}, ${index + 1}, true,
        1, 6, 1, ${item.weight}, ${{ synthetic }}::jsonb
      )
      RETURNING id
    `;
    criterionIds[item.key] = criterion.id;
  }

  await sql`
    UPDATE app.rubric_versions
       SET sealed_at = now(),
           approved_at = ${options.approvedAt ? new Date(options.approvedAt) : null},
           approval_reference = ${options.approvalReference ?? null}
     WHERE id = ${rubric.id}
  `;

  const configDigest = new Bun.CryptoHasher('sha256')
    .update(`ai-bundle-${suffix}`)
    .digest('hex');
  const [aiBundle] = await sql`
    INSERT INTO app.ai_configuration_versions
      (activity_type, configuration_key, version_no, rubric_version_id,
       capabilities, config_digest, sealed_at)
    VALUES (
      'conversation',
      ${`conv-ai-${suffix}`},
      1,
      ${rubric.id},
      ${{ schemaVersion: 1, synthetic }}::jsonb,
      ${configDigest},
      now()
    )
    RETURNING id
  `;

  const [activity] = await sql`
    INSERT INTO app.activity_configurations (scenario_id, activity_type)
    VALUES (${scenario.id}, 'conversation')
    RETURNING id
  `;
  const [configVersion] = await sql`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (${activity.id}, 1, 'conversation', ${aiBundle.id})
    RETURNING id
  `;
  await sql`
    INSERT INTO app.conversation_configurations
      (configuration_version_id, initiator, guest_profile, student_role,
       meaning, reference_dialogues, rules, simulation_facts,
       simulation_events, adaptive_prompts, objective_rules,
       inactivity_limit_ms, max_duration_ms)
    VALUES (
      ${configVersion.id},
      ${initiator},
      ${{
        name: '[SYNTHETIC] Guest',
        personality: ['polite'],
        preferences: ['window table'],
        requirements: ['vegetarian'],
        brief: null,
      }}::jsonb,
      'waiter',
      'Synthetic communicative goal.',
      ${[{ speaker: 'guest', text: 'PRIVATE_REFERENCE_DIALOGUE' }]}::jsonb,
      ${[{ key: 'rule-1', text: 'Be polite.' }]}::jsonb,
      ${simulationFacts}::jsonb,
      ${simulationEvents}::jsonb,
      ${[]}::jsonb,
      ${objectiveRules}::jsonb,
      ${inactivityLimitMs},
      ${maxDurationMs}
    )
  `;

  await sql`
    UPDATE app.activity_configuration_versions
       SET sealed_at = now()
     WHERE id = ${configVersion.id}
  `;
  await sql`
    UPDATE app.activity_configurations
       SET published_version_id = ${configVersion.id},
           enabled = ${enabled}
     WHERE id = ${activity.id}
  `;
  if (synthetic) {
    await registerSyntheticProvenance(createDatabaseFacade(sql), {
      activityType: 'conversation',
      unitVersionId: unitVersion.id,
      scenarioVersionId: scenarioVersion.id,
      configurationVersionId: configVersion.id,
      aiConfigurationVersionId: aiBundle.id,
      rubricVersionId: rubric.id,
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
    rubricVersionId: rubric.id,
    criterionIds,
  };
}
