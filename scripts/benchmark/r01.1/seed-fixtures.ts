import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  ensureDir,
  labelDatabaseUrl,
  R01_BANNER_TITLE,
  R011_EVIDENCE_DEFAULT,
  R01_LECTURER,
  R01_MAIN_ROOT,
  R011_TEMP_ROOT,
  serverEnvironment,
  type R011Label,
  writeJson,
} from './lib';

const label = process.argv[2] as R011Label | undefined;
if (label !== 'before' && label !== 'after') {
  throw new Error('Usage: seed-fixtures.ts <before|after>');
}
const baseUrl = process.env.R01_BASE_URL ?? 'http://127.0.0.1:3210';
const databaseUrl = labelDatabaseUrl(label);

// Set fixture-related env before importing e2e support modules (they read env at import).
// DATABASE_URL intentionally stays the development URL so the repository guard
// can prove E2E_DATABASE_URL is a distinct isolated test database.
Object.assign(process.env, {
  E2E_DATABASE_URL: databaseUrl,
  E2E_BASE_URL: baseUrl,
  E2E_LECTURER_EMAIL: R01_LECTURER.email,
  E2E_LECTURER_PASSWORD: R01_LECTURER.password,
  BOOTSTRAP_LECTURER_EMAIL: R01_LECTURER.email,
  BOOTSTRAP_LECTURER_PASSWORD: R01_LECTURER.password,
  BOOTSTRAP_LECTURER_NAME: R01_LECTURER.name,
  ASSERT_STORAGE_DRIVER: 'mock',
  ASSET_STORAGE_DRIVER: 'mock',
  AI_PROVIDER_MODE: 'mock',
  AI_LIVE_MODE: 'mock',
  AI_EVALUATOR_MODE: 'mock',
  AI_SPEECH_MODE: 'mock',
  AI_TTS_MODE: 'mock',
});

const { runMigrations } = await import('../../../scripts/database/migrate');
const { seedE2eLearningFixtures } =
  await import('../../../e2e/support/seed-learning');
const { seedBrowserFixtures } =
  await import('../../../e2e/support/browser-fixtures');
const { seedDashboardResultsFixtures } =
  await import('../../../e2e/support/seed-dashboard-results');
const { setProfileStatus, LECTURER_EMAIL } =
  await import('../../../e2e/support/accounts');
const { lecturerCookie, createFixtureBanner, listFixtureBanners } =
  await import('../../../e2e/support/banners');

function hashValue(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(value))
    .digest('hex')
    .slice(0, 16);
}

async function seedBenchmarkUnits(url: string): Promise<void> {
  const sql = new SQL(url, { max: 1 });
  const units = [
    {
      slug: 'benchmark-spa-welcome',
      title: 'Benchmark Spa Welcome',
      summary: 'Synthetic benchmark unit for front-desk spa welcome practice.',
      objectives: [
        {
          key: 'welcome-greeting',
          text: 'Greet spa guests and confirm appointment details.',
        },
      ],
      materialText:
        'Synthetic benchmark material for spa welcome reading practice.',
      scenario: {
        slug: 'spa-welcome-call',
        title: 'Spa Welcome Call',
        summary: 'Confirm a spa appointment and explain preparation guidance.',
        objectives: [
          {
            key: 'confirm-appointment',
            text: 'Confirm the guest name, time and requested treatment.',
          },
        ],
        setting: 'Hotel spa reception',
        studentRole: 'Spa Receptionist',
        brief: 'Welcome the guest and confirm all appointment details.',
      },
    },
    {
      slug: 'benchmark-checkout-courtesy',
      title: 'Benchmark Checkout Courtesy',
      summary: 'Synthetic benchmark unit for checkout courtesy exchanges.',
      objectives: [
        {
          key: 'confirm-settlement',
          text: 'Confirm the final invoice and explain payment options politely.',
        },
      ],
      materialText:
        'Synthetic benchmark material for checkout courtesy reading practice.',
      scenario: {
        slug: 'checkout-guest-help',
        title: 'Checkout Guest Help',
        summary:
          'Assist a departing guest with invoice questions and luggage timing.',
        objectives: [
          {
            key: 'explain-invoice',
            text: 'Explain the invoice clearly and offer a receipt copy.',
          },
        ],
        setting: 'Hotel front desk checkout',
        studentRole: 'Front Desk Agent',
        brief: 'Help the guest settle the invoice and arrange luggage.',
      },
    },
  ] as const;
  try {
    await sql.begin(async (tx) => {
      for (const spec of units) {
        const existing = await tx`
          SELECT id FROM app.learning_units WHERE slug = ${spec.slug} LIMIT 1
        `;
        let unitId: string;
        if (existing.length > 0) {
          unitId = existing[0]!.id;
        } else {
          const [unit] = await tx`
            INSERT INTO app.learning_units (slug)
            VALUES (${spec.slug})
            RETURNING id
          `;
          unitId = unit!.id;
          const [unitVersion] = await tx`
            INSERT INTO app.learning_unit_versions
              (unit_id, version_no, sealed_at, title, summary, objectives, materials)
            VALUES (
              ${unitId},
              1,
              now(),
              ${`[SYNTHETIC] ${spec.title}`},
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
          await tx`
            UPDATE app.learning_units
               SET published_version_id = ${unitVersion!.id},
                   slug_locked_at = now()
             WHERE id = ${unitId}
          `;
        }
        const existingScenario = await tx`
          SELECT id FROM app.scenarios
           WHERE unit_id = ${unitId} AND slug = ${spec.scenario.slug}
           LIMIT 1
        `;
        if (existingScenario.length === 0) {
          const [scenario] = await tx`
            INSERT INTO app.scenarios (unit_id, slug)
            VALUES (${unitId}, ${spec.scenario.slug})
            RETURNING id
          `;
          const [scenarioVersion] = await tx`
            INSERT INTO app.scenario_versions
              (scenario_id, version_no, sealed_at, title, summary, objectives, context, materials)
            VALUES (
              ${scenario!.id},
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
          await tx`
            UPDATE app.scenarios
               SET published_version_id = ${scenarioVersion!.id},
                   slug_locked_at = now()
             WHERE id = ${scenario!.id}
          `;
        }
      }
    });
  } finally {
    await sql.close({ timeout: 1 });
  }
}

/**
 * Adds a minimal published conversation configuration to each benchmark
 * scenario and to the draft-only `vocab-focus-b05` fixture so the public
 * catalog exposes exactly six published units. The configuration payload is
 * cloned from the existing synthetic E2E conversation template.
 */
async function seedBenchmarkConversationConfigurations(
  url: string,
): Promise<void> {
  const sql = new SQL(url, { max: 1 });
  try {
    await sql.begin(async (tx) => {
      const [template] = (await tx`
        SELECT acv.ai_configuration_version_id, acv.id AS version_id
          FROM app.activity_configurations AS ac
          JOIN app.activity_configuration_versions AS acv
            ON acv.id = ac.published_version_id
         WHERE ac.activity_type = 'conversation'
           AND ac.enabled = true
           AND acv.sealed_at IS NOT NULL
         ORDER BY ac.created_at, ac.id
         LIMIT 1
      `) as
        | { ai_configuration_version_id: string; version_id: string }[]
        | { ai_configuration_version_id: string; version_id: string }[];
      const templateRow = template;
      if (!templateRow) {
        throw new Error(
          'No published synthetic conversation configuration template found',
        );
      }
      const targets = [
        { unitSlug: 'benchmark-spa-welcome', scenarioSlug: 'spa-welcome-call' },
        {
          unitSlug: 'benchmark-checkout-courtesy',
          scenarioSlug: 'checkout-guest-help',
        },
        { unitSlug: 'vocab-focus-b05', scenarioSlug: 'vocab-learning' },
      ];
      for (const target of targets) {
        const [scenario] = (await tx`
          SELECT s.id
            FROM app.scenarios AS s
            JOIN app.learning_units AS lu ON lu.id = s.unit_id
           WHERE lu.slug = ${target.unitSlug}
             AND s.slug = ${target.scenarioSlug}
           LIMIT 1
        `) as { id: string }[];
        if (!scenario) {
          throw new Error(
            `Missing benchmark scenario ${target.unitSlug}/${target.scenarioSlug}`,
          );
        }
        const [existing] = (await tx`
          SELECT id, published_version_id
            FROM app.activity_configurations
           WHERE scenario_id = ${scenario.id}
             AND activity_type = 'conversation'
           LIMIT 1
        `) as { id: string; published_version_id: string | null }[];
        if (existing?.published_version_id) continue;
        let configurationId = existing?.id;
        if (!configurationId) {
          const [created] = (await tx`
            INSERT INTO app.activity_configurations (scenario_id, activity_type)
            VALUES (${scenario.id}, 'conversation')
            RETURNING id
          `) as { id: string }[];
          configurationId = created!.id;
        }
        const [versionNoRow] = (await tx`
          SELECT COALESCE(max(version_no), 0)::int + 1 AS next_version
            FROM app.activity_configuration_versions
           WHERE configuration_id = ${configurationId}
        `) as { next_version: number }[];
        const [version] = (await tx`
          INSERT INTO app.activity_configuration_versions
            (configuration_id, version_no, activity_type, ai_configuration_version_id)
          VALUES (
            ${configurationId},
            ${versionNoRow?.next_version ?? 1},
            'conversation',
            ${templateRow.ai_configuration_version_id}
          )
          RETURNING id
        `) as { id: string }[];
        await tx`
          INSERT INTO app.conversation_configurations
            (configuration_version_id, initiator, reference_dialogues,
             guest_profile, student_role, meaning, rules, simulation_facts,
             simulation_events, adaptive_prompts, objective_rules,
             expected_outcome, inactivity_limit_ms, max_duration_ms,
             schema_version)
          SELECT
            ${version!.id},
            initiator,
            reference_dialogues,
            guest_profile,
            student_role,
            meaning,
            rules,
            simulation_facts,
            simulation_events,
            adaptive_prompts,
            objective_rules,
            expected_outcome,
            inactivity_limit_ms,
            max_duration_ms,
            schema_version
            FROM app.conversation_configurations
           WHERE configuration_version_id = ${templateRow.version_id}
        `;
        await tx`
          UPDATE app.activity_configuration_versions
             SET sealed_at = now()
           WHERE id = ${version!.id}
        `;
        await tx`
          UPDATE app.activity_configurations
             SET enabled = true,
                 published_version_id = ${version!.id}
           WHERE id = ${configurationId}
        `;
      }
    });
  } finally {
    await sql.close({ timeout: 1 });
  }
}
const POLLING_SESSION_SLUGS = [
  'ses-r0poll0000000000000000000001',
  'ses-r0poll0000000000000000000002',
  'ses-r0poll0000000000000000000003',
  'ses-r0poll0000000000000000000004',
  'ses-r0poll0000000000000000000005',
] as const;

async function seedPollingSessions(
  url: string,
  sourceSlug: string,
): Promise<string[]> {
  const sql = new SQL(url, { max: 1 });
  try {
    await sql.begin(async (tx) => {
      for (const [index, slug] of POLLING_SESSION_SLUGS.entries()) {
        const existing = await tx`
          SELECT id FROM app.practice_sessions WHERE slug = ${slug} LIMIT 1
        `;
        if (existing.length > 0) continue;
        const base = new Date(Date.UTC(2026, 11, 1, 9, 0, 0) + index * 60_000);
        const started = new Date(base.getTime() + 1000);
        const ended = new Date(base.getTime() + 2000);
        const [source] = (await tx`
          SELECT ps.*,
                 cs.objective_outcomes,
                 cs.objective_schema_version,
                 cs.student_turn_count,
                 cs.interruption_count,
                 cs.resume_count,
                 ar.rubric_version_id AS source_rubric_version_id,
                 ar.score_schema_version AS source_score_schema_version
            FROM app.practice_sessions AS ps
            JOIN app.conversation_sessions AS cs ON cs.session_id = ps.id
            JOIN app.assessment_results AS ar ON ar.session_id = ps.id
           WHERE ps.slug = ${sourceSlug}
           LIMIT 1
        `) as Array<Record<string, unknown>>;
        if (!source) {
          throw new Error(
            `Missing pending polling source session ${sourceSlug}`,
          );
        }
        const [inserted] = (await tx`
          INSERT INTO app.practice_sessions
            (student_id, slug, unit_version_id, scenario_version_id,
             activity_configuration_version_id, activity_type,
             ai_configuration_version_id, creation_key, interaction_status,
             end_reason, started_at, ended_at, last_activity_at, state_revision,
             synthetic, created_at, updated_at)
          SELECT student_id, ${slug}, unit_version_id, scenario_version_id,
                 activity_configuration_version_id, activity_type,
                 ai_configuration_version_id, ${`r0-polling-${index + 1}`},
                 'finished', 'manual_finish', ${started}, ${ended}, ${ended}, 0,
                 true, ${base}, ${ended}
            FROM app.practice_sessions
           WHERE id = ${String(source.id)}
          RETURNING id
        `) as { id: string }[];
        await tx`
          INSERT INTO app.conversation_sessions
            (session_id, objective_outcomes, objective_schema_version,
             student_turn_count, interruption_count, resume_count)
          VALUES (
            ${inserted!.id},
            null,
            ${Number(source.objective_schema_version ?? 1)},
            ${Number(source.student_turn_count ?? 0)},
            ${Number(source.interruption_count ?? 0)},
            ${Number(source.resume_count ?? 0)}
          )
        `;
        await tx`
          INSERT INTO app.assessment_results
            (session_id, rubric_version_id, ai_configuration_version_id,
             status, final_score, weighted_mean, cefr_level, feedback_status,
             feedback, feedback_language, score_details, score_schema_version,
             assessed_at, feedback_at, failure_code, processing_revision,
             created_at, updated_at)
          VALUES (
            ${inserted!.id},
            ${String(source.rubric_version_id ?? source.source_rubric_version_id)},
            ${String(source.ai_configuration_version_id)},
            'pending', NULL, NULL, NULL, 'pending', NULL, NULL, NULL,
            ${Number(source.source_score_schema_version ?? 1)},
            NULL, NULL, NULL, 0, ${base}, ${ended}
          )
        `;
      }
    });
  } finally {
    await sql.close({ timeout: 1 });
  }
  return [...POLLING_SESSION_SLUGS];
}

async function ensureBanner(): Promise<{ id: string; title: string }> {
  const cookie = await lecturerCookie();
  const existing = (await listFixtureBanners(cookie)).find(
    (banner) => banner.locales.en.title === R01_BANNER_TITLE,
  );
  if (existing) {
    return { id: existing.id, title: R01_BANNER_TITLE };
  }
  // The mock asset storage is process-local and resets on server restart, so
  // R01 seeds a text banner only. This keeps read-only navigation free of a
  // stale mock-content 404 while still exercising banner reads.
  const created = await createFixtureBanner(cookie, R01_BANNER_TITLE, true);
  return { id: created.id, title: R01_BANNER_TITLE };
}

async function collectFixtureManifest(url: string) {
  const sql = new SQL(url, { max: 1 });
  const selectedTables = [
    'learning_units',
    'learning_unit_versions',
    'scenarios',
    'scenario_versions',
    'activity_configurations',
    'activity_configuration_versions',
    'user_profiles',
    'rubric_versions',
    'practice_sessions',
    'assessment_results',
    'conversation_sessions',
    'activity_sessions',
    'activity_answers',
    'activity_statistics',
    'scenario_statistics',
    'student_statistics',
    'student_activity_statistics',
    'learning_assets',
    'banners',
    'banner_translations',
  ];
  try {
    const existing = (await sql`
      SELECT table_name
        FROM information_schema.tables
       WHERE table_schema = 'app'
       ORDER BY table_name
    `) as { table_name: string }[];
    const available = new Set(existing.map((row) => row.table_name));
    const tables: Record<string, { rows: number; hash: string }> = {};
    for (const table of selectedTables) {
      if (!available.has(table)) continue;
      const rows = (await sql.unsafe(
        `SELECT row_to_json(t)::text AS doc FROM app."${table}" AS t ORDER BY row_to_json(t)::text`,
      )) as { doc: string }[];
      tables[table] = {
        rows: rows.length,
        hash: hashValue(rows.map((row) => row.doc)),
      };
    }
    const [unitCount] = (await sql`
      SELECT count(*)::int AS count
        FROM app.learning_units
       WHERE published_version_id IS NOT NULL
    `) as { count: number }[];
    const [scenarioCount] = (await sql`
      SELECT count(*)::int AS count
        FROM app.scenarios
       WHERE published_version_id IS NOT NULL
    `) as { count: number }[];
    const unitRows = (await sql`
      SELECT lu.slug,
             luv.title,
             count(s.id)::int AS scenario_count
        FROM app.learning_units AS lu
        JOIN app.learning_unit_versions AS luv
          ON luv.id = lu.published_version_id
        LEFT JOIN app.scenarios AS s ON s.unit_id = lu.id
       WHERE lu.published_version_id IS NOT NULL
       GROUP BY lu.slug, luv.title
       ORDER BY lu.slug
    `) as { slug: string; title: string; scenario_count: number }[];
    const accounts = (await sql`
      SELECT u.email, p.role, p.status
        FROM app.users AS u
        JOIN app.user_profiles AS p ON p.auth_user_id = u.id
       ORDER BY u.email
    `) as { email: string; role: string; status: string }[];
    return {
      generatedAt: new Date().toISOString(),
      publishedUnits: unitCount?.count ?? 0,
      publishedScenarios: scenarioCount?.count ?? 0,
      units: unitRows,
      accounts: accounts.map((row) => ({
        email: row.email,
        role: row.role,
        status: row.status,
      })),
      tables,
    };
  } finally {
    await sql.close({ timeout: 1 });
  }
}

await runMigrations(databaseUrl);
const bootstrapEnv = serverEnvironment(label, baseUrl, databaseUrl);
const bootstrap = Bun.spawnSync({
  cmd: ['bun', 'scripts/auth/bootstrap-lecturer.ts'],
  cwd: R01_MAIN_ROOT,
  env: { ...process.env, ...bootstrapEnv },
  stdout: 'pipe',
  stderr: 'pipe',
});
const bootstrapOutput = `${bootstrap.stdout.toString()}\n${bootstrap.stderr.toString()}`;
if (bootstrap.exitCode !== 0 && !bootstrapOutput.includes('LECTURER_EXISTS')) {
  throw new Error(
    `Lecturer bootstrap failed with exit ${bootstrap.exitCode}: ${bootstrapOutput.slice(0, 400)}`,
  );
}

await seedE2eLearningFixtures(databaseUrl);
await seedBenchmarkUnits(databaseUrl);
await seedBenchmarkConversationConfigurations(databaseUrl);
const active = await setProfileStatus(LECTURER_EMAIL, 'active');
if (active !== 1) {
  throw new Error(
    'Synthetic R01 Lecturer profile was not found after bootstrap',
  );
}
const browserFixtures = await seedBrowserFixtures(baseUrl);
const dashboardFixtures = await seedDashboardResultsFixtures(
  databaseUrl,
  baseUrl,
);
const pollingSessionSlugs = await seedPollingSessions(
  databaseUrl,
  dashboardFixtures.studentASessionSlugs.conversationLatestPending,
);
const banner = await ensureBanner();
const manifest = await collectFixtureManifest(databaseUrl);

ensureDir(R011_TEMP_ROOT);
ensureDir(R011_EVIDENCE_DEFAULT);
writeJson(path.join(R011_TEMP_ROOT, `fixture-state-${label}.json`), {
  label,
  databaseUrl: databaseUrl.replace(/\/\/.*@/, '//***@'),
  baseUrl,
  lecturer: {
    email: R01_LECTURER.email,
    name: R01_LECTURER.name,
  },
  studentA: {
    name: 'QA Dashboard Student A',
    email: 'e2e-dashboard-student-a@example.test',
  },
  studentB: {
    name: 'QA Dashboard Student B',
    email: 'e2e-dashboard-student-b@example.test',
  },
  browserFixtures: {
    conversationSessionSlug: browserFixtures.conversationSessionSlug,
    activitySessionSlug: browserFixtures.activitySessionSlug,
  },
  dashboardFixtures: dashboardFixtures.studentASessionSlugs
    ? {
        studentA: dashboardFixtures.studentASessionSlugs,
        studentB: dashboardFixtures.studentBSessionSlugs,
      }
    : null,
  pollingSessionSlugs,
  banner,
  manifest,
});
writeJson(path.join(R011_EVIDENCE_DEFAULT, `fixture-manifest-${label}.json`), {
  label,
  ...manifest,
  banner,
  fixtureSets: {
    browserFixtures: {
      conversationSessionSlug: browserFixtures.conversationSessionSlug,
      activitySessionSlug: browserFixtures.activitySessionSlug,
    },
    dashboardFixtures: dashboardFixtures.studentASessionSlugs
      ? {
          studentA: dashboardFixtures.studentASessionSlugs,
          studentB: dashboardFixtures.studentBSessionSlugs,
        }
      : null,
    pollingSessions: pollingSessionSlugs,
  },
});
console.log(
  JSON.stringify({
    label,
    publishedUnits: manifest.publishedUnits,
    publishedScenarios: manifest.publishedScenarios,
    accounts: manifest.accounts.length,
    bannerTitle: banner.title,
    fixtureManifest: path.join(
      R011_EVIDENCE_DEFAULT,
      `fixture-manifest-${label}.json`,
    ),
  }),
);
