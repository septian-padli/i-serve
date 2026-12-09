import { SQL } from 'bun';
import {
  isLoopbackTarget,
  isTestDatabaseName,
  parseDatabaseTarget,
} from './guard';

const SYNTHETIC_UNIT_SLUG = 'synthetic-foundation-unit';

const USAGE =
  'Usage: bun scripts/database/seed.ts --dev | --test | --confirm\n' +
  '  --dev      local loopback development database\n' +
  '  --test     local loopback test-named database\n' +
  '  --confirm  explicit confirmation for any other DATABASE_URL';

/**
 * Seeds one explicitly synthetic, unpublished Unit/Scenario/Conversation draft.
 * No student identity, academic value, approved rubric or real content is
 * created. Idempotent by unit slug: a second run leaves the database unchanged.
 */
export async function seedSyntheticDraft(
  sql: SQL,
): Promise<'seeded' | 'exists'> {
  return sql.begin(async (tx) => {
    const existing = await tx`
      SELECT id FROM app.learning_units WHERE slug = ${SYNTHETIC_UNIT_SLUG}
    `;
    if (existing.length > 0) {
      return 'exists';
    }

    const [unit] = await tx`
      INSERT INTO app.learning_units (slug)
      VALUES (${SYNTHETIC_UNIT_SLUG})
      RETURNING id
    `;
    await tx`
      INSERT INTO app.learning_unit_versions
        (unit_id, version_no, title, summary, objectives, materials)
      VALUES (
        ${unit.id}, 1,
        '[SYNTHETIC] Foundation Unit',
        'Unpublished synthetic fixture for development and database tests.',
        ${[{ key: 'synthetic-objective', text: 'Synthetic objective only.' }]}::jsonb,
        ${{ schemaVersion: 1, type: 'doc', content: [] }}::jsonb
      )
    `;

    const [scenario] = await tx`
      INSERT INTO app.scenarios (unit_id, slug)
      VALUES (${unit.id}, 'synthetic-demo-scenario')
      RETURNING id
    `;
    await tx`
      INSERT INTO app.scenario_versions
        (scenario_id, version_no, title, summary, objectives, context)
      VALUES (
        ${scenario.id}, 1,
        '[SYNTHETIC] Demo Scenario',
        'Unpublished synthetic scenario context.',
        ${[{ key: 'synthetic-scenario-objective', text: 'Synthetic objective only.' }]}::jsonb,
        ${{
          schemaVersion: 1,
          roles: { student: 'waiter', guest: 'synthetic guest' },
          facts: { restaurant: '[SYNTHETIC] Example Restaurant' },
        }}::jsonb
      )
    `;

    const [rubric] = await tx`
      INSERT INTO app.rubric_versions
        (activity_type, rubric_key, version_no, label, source_reference)
      VALUES (
        'conversation', 'synthetic-conversation-rubric', 1,
        '[SYNTHETIC] Conversation rubric fixture',
        'synthetic-foundation-seed'
      )
      RETURNING id
    `;
    const configDigest = new Bun.CryptoHasher('sha256')
      .update('synthetic-conversation-bundle-v1')
      .digest('hex');
    const [aiConfiguration] = await tx`
      INSERT INTO app.ai_configuration_versions
        (activity_type, configuration_key, version_no, rubric_version_id, capabilities, config_digest)
      VALUES (
        'conversation', 'synthetic-conversation-bundle', 1, ${rubric.id},
        ${{ schemaVersion: 1, note: 'Synthetic fixture; no provider binding.' }}::jsonb,
        ${configDigest}
      )
      RETURNING id
    `;

    const [configuration] = await tx`
      INSERT INTO app.activity_configurations (scenario_id, activity_type)
      VALUES (${scenario.id}, 'conversation')
      RETURNING id
    `;
    const [version] = await tx`
      INSERT INTO app.activity_configuration_versions
        (configuration_id, version_no, activity_type, ai_configuration_version_id)
      VALUES (${configuration.id}, 1, 'conversation', ${aiConfiguration.id})
      RETURNING id
    `;
    await tx`
      INSERT INTO app.conversation_configurations
        (configuration_version_id, initiator, guest_profile, student_role, meaning,
         reference_dialogues, rules, simulation_facts, simulation_events,
         adaptive_prompts, objective_rules)
      VALUES (
        ${version.id}, 'ai',
        ${{ name: '[SYNTHETIC] Guest', preferences: [], note: 'Not a real person.' }}::jsonb,
        'waiter',
        'Synthetic communicative mission.',
        ${[{ speaker: 'guest', text: 'Synthetic reference utterance.' }]}::jsonb,
        ${[{ key: 'synthetic-rule', text: 'Synthetic rule.' }]}::jsonb,
        ${{ schemaVersion: 1, restaurant: '[SYNTHETIC] Example Restaurant' }}::jsonb,
        ${[]}::jsonb,
        ${[]}::jsonb,
        ${[{ key: 'synthetic-scenario-objective', evidence: 'synthetic' }]}::jsonb
      )
    `;

    return 'seeded';
  });
}

if (import.meta.main) {
  const flags = Bun.argv.slice(2);
  const modes = [
    flags.includes('--dev') ? 'development' : null,
    flags.includes('--test') ? 'test' : null,
    flags.includes('--confirm') ? 'confirmed' : null,
  ].filter(
    (mode): mode is 'development' | 'test' | 'confirmed' => mode !== null,
  );

  if (modes.length !== 1) {
    console.error(USAGE);
    process.exit(1);
  }
  const mode = modes[0];

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }

  const target = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
  if (mode === 'development') {
    if (!isLoopbackTarget(target)) {
      console.error('--dev targets a loopback development database only');
      process.exit(1);
    }
    if (isTestDatabaseName(target.database)) {
      console.error('--dev refuses a test-named database; use --test');
      process.exit(1);
    }
  }
  if (mode === 'test') {
    if (!isLoopbackTarget(target)) {
      console.error('--test targets a loopback test database only');
      process.exit(1);
    }
    if (!isTestDatabaseName(target.database)) {
      console.error(
        '--test requires a test-named database such as iserve_test',
      );
      process.exit(1);
    }
  }
  if (mode === 'confirmed' && !isLoopbackTarget(target)) {
    console.warn(
      `WARNING: seeding non-loopback database "${target.database}" after explicit --confirm`,
    );
  }

  const sql = new SQL(databaseUrl, { max: 1 });
  try {
    const result = await seedSyntheticDraft(sql);
    console.log(
      result === 'seeded'
        ? 'Synthetic draft seeded.'
        : 'Synthetic draft already present.',
    );
  } finally {
    await sql.close();
  }
}
