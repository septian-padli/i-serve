import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import {
  ensureDir,
  R05_DATABASE_NAMES,
  R05_EVIDENCE_DEFAULT,
  R05_TEMP_ROOT,
  r05DatabaseUrl,
  withAdminSql,
  writeJson,
  type R05Label,
} from './lib';

const label = (process.argv[2] as R05Label | undefined) ?? 'before';
const SIZES = [100, 1000] as const;
const SEED = 20261220;
const TEMPLATE_NAME = R05_DATABASE_NAMES[label];
const BASE_NAME = TEMPLATE_NAME.replace(/_test$/, '');
const SCALE_NAMES = {
  100: `${BASE_NAME}_scale100_test`,
  1000: `${BASE_NAME}_scale1000_test`,
} as const;

function deterministicId(sequence: number): string {
  return `01900000-0000-7000-8000-${sequence.toString(16).padStart(12, '0')}`;
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function scaleSpec(index: number, size: number) {
  const pattern = index % 10;
  const slug = `scale-${size}-${String(index + 1).padStart(4, '0')}`;
  const duplicateTitles = [
    'Scale Shared Title A',
    'Scale Shared Title B',
    'Scale Shared Title C',
  ];
  const base = {
    slug,
    title:
      pattern === 8 || pattern === 9
        ? duplicateTitles[index % duplicateTitles.length]!
        : pattern === 7
          ? 'Scale Ineligible No Scenario'
          : `Scale Unit ${String(index + 1).padStart(4, '0')}`,
    summary:
      index % 7 === 0
        ? null
        : `Synthetic scale summary for ${slug} with pattern ${pattern}.`,
    objectives:
      pattern === 1
        ? []
        : Array.from(
            { length: pattern === 2 || pattern === 9 ? 3 : 1 },
            (_, i) => ({
              key: `objective-${i + 1}`,
              text: `Synthetic objective ${i + 1} for ${slug}.`,
            }),
          ),
    published: pattern !== 5,
    scenarios: [] as Array<{
      published: boolean;
      configs: Array<{
        activityType: 'conversation' | 'activity' | 'vocab_focus';
        enabled: boolean;
        published: boolean;
      }>;
    }>,
  };
  if (pattern === 0) {
    base.scenarios = [
      {
        published: true,
        configs: [
          { activityType: 'conversation', enabled: true, published: true },
          { activityType: 'vocab_focus', enabled: true, published: true },
        ],
      },
      {
        published: true,
        configs: [
          { activityType: 'conversation', enabled: true, published: true },
        ],
      },
    ];
  } else if (pattern === 1) {
    base.scenarios = [
      {
        published: true,
        configs: [
          { activityType: 'conversation', enabled: true, published: true },
          { activityType: 'vocab_focus', enabled: true, published: true },
        ],
      },
    ];
  } else if (pattern === 2) {
    base.scenarios = [
      {
        published: true,
        configs: [
          { activityType: 'conversation', enabled: false, published: false },
          { activityType: 'vocab_focus', enabled: true, published: true },
        ],
      },
    ];
  } else if (pattern === 3) {
    base.scenarios = [
      {
        published: true,
        configs: [
          { activityType: 'conversation', enabled: true, published: true },
        ],
      },
    ];
  } else if (pattern === 4) {
    base.scenarios = [
      {
        published: true,
        configs: [
          { activityType: 'vocab_focus', enabled: false, published: true },
        ],
      },
    ];
  } else if (pattern === 6) {
    base.scenarios = [
      {
        published: false,
        configs: [
          { activityType: 'conversation', enabled: true, published: true },
        ],
      },
    ];
  } else if (pattern === 7) {
    base.scenarios = [];
  } else if (pattern === 8) {
    base.scenarios = [
      {
        published: true,
        configs: [
          { activityType: 'conversation', enabled: true, published: true },
        ],
      },
      {
        published: false,
        configs: [
          { activityType: 'vocab_focus', enabled: true, published: true },
        ],
      },
    ];
  } else if (pattern === 9) {
    base.scenarios = [
      {
        published: true,
        configs: [
          { activityType: 'vocab_focus', enabled: true, published: true },
        ],
      },
    ];
  }
  return base;
}

await withAdminSql('postgres', async (sql) => {
  for (const size of SIZES) {
    const targetName = SCALE_NAMES[size];
    const exists = (await sql`
      SELECT 1 AS found FROM pg_database WHERE datname = ${targetName}
    `) as { found: number }[];
    if (exists.length > 0) {
      await sql`
        SELECT pg_terminate_backend(pid)
          FROM pg_stat_activity
         WHERE datname IN (${targetName}, ${TEMPLATE_NAME})
           AND pid <> pg_backend_pid()
      `;
      await sql.unsafe(`DROP DATABASE "${targetName}"`);
    }
    const templateExists = (await sql`
      SELECT 1 AS found FROM pg_database WHERE datname = ${TEMPLATE_NAME}
    `) as { found: number }[];
    if (templateExists.length === 0) {
      throw new Error(
        `Template database ${TEMPLATE_NAME} is missing; seed before scale profiling`,
      );
    }
    await sql.unsafe(
      `CREATE DATABASE "${targetName}" WITH TEMPLATE "${TEMPLATE_NAME}"`,
    );
  }
});

let sequence = 1;
const results: Array<Record<string, unknown>> = [];
for (const size of SIZES) {
  const targetName = SCALE_NAMES[size];
  const url = r05DatabaseUrl(targetName);
  const sql = new SQL(url, { max: 1 });
  try {
    const [existingUnits] = (await sql`
      SELECT count(*)::int AS count
        FROM app.learning_units
    `) as { count: number }[];
    const extra = Math.max(0, size - (existingUnits?.count ?? 0));
    const templateAiRows = (await sql`
      SELECT ac.activity_type, acv.id AS template_version_id,
             acv.ai_configuration_version_id
        FROM app.activity_configuration_versions AS acv
        JOIN app.activity_configurations AS ac
          ON ac.id = acv.configuration_id
       WHERE acv.sealed_at IS NOT NULL
         AND acv.ai_configuration_version_id IS NOT NULL
       ORDER BY acv.created_at, acv.id
    `) as Array<{
      activity_type: string;
      template_version_id: string;
      ai_configuration_version_id: string;
    }>;
    const aiByType = new Map<string, string>();
    const templateVersionByType = new Map<string, string>();
    for (const row of templateAiRows) {
      if (!aiByType.has(row.activity_type)) {
        aiByType.set(row.activity_type, row.ai_configuration_version_id);
        templateVersionByType.set(row.activity_type, row.template_version_id);
      }
    }
    for (const type of ['conversation', 'vocab_focus'] as const) {
      if (!aiByType.has(type) || !templateVersionByType.has(type)) {
        throw new Error(`Missing ${type} configuration template`);
      }
    }
    await sql.begin(async (tx) => {
      for (let index = 0; index < extra; index += 1) {
        const spec = scaleSpec(index, size);
        const unitId = deterministicId(sequence++);
        await tx`
          INSERT INTO app.learning_units (id, slug, published_version_id, slug_locked_at)
          VALUES (${unitId}, ${spec.slug}, NULL, NULL)
        `;
        const unitVersionId = deterministicId(sequence++);
        await tx`
          INSERT INTO app.learning_unit_versions
            (id, unit_id, version_no, sealed_at, title, summary, objectives, materials, schema_version)
          VALUES (
            ${unitVersionId},
            ${unitId},
            1,
            ${spec.published ? new Date('2026-12-20T00:00:00Z') : null},
            ${spec.title},
            ${spec.summary},
            ${spec.objectives}::jsonb,
            ${{
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    {
                      type: 'text',
                      text: `Synthetic scale material ${spec.slug}`,
                    },
                  ],
                },
              ],
            }}::jsonb,
            1
          )
        `;
        if (spec.published) {
          await tx`
            UPDATE app.learning_units
               SET published_version_id = ${unitVersionId},
                   slug_locked_at = ${new Date('2026-12-20T00:00:00Z')}
             WHERE id = ${unitId}
          `;
        }
        for (const [scenarioIndex, scenarioSpec] of spec.scenarios.entries()) {
          const scenarioId = deterministicId(sequence++);
          const scenarioSlug = `scenario-${scenarioIndex + 1}`;
          await tx`
            INSERT INTO app.scenarios (id, unit_id, slug, published_version_id, slug_locked_at)
            VALUES (${scenarioId}, ${unitId}, ${scenarioSlug}, NULL, NULL)
          `;
          const scenarioVersionId = deterministicId(sequence++);
          await tx`
            INSERT INTO app.scenario_versions
              (id, scenario_id, version_no, sealed_at, title, summary, objectives, context, materials, schema_version)
            VALUES (
              ${scenarioVersionId},
              ${scenarioId},
              1,
              ${scenarioSpec.published ? new Date('2026-12-20T00:00:00Z') : null},
              ${`Scenario ${scenarioIndex + 1} for ${spec.slug}`},
              ${`Synthetic scenario summary for ${spec.slug}.`},
              ${[
                {
                  key: 'scenario-objective',
                  text: `Synthetic scenario objective for ${spec.slug}.`,
                },
              ]}::jsonb,
              ${{
                publicContext: {
                  setting: 'Synthetic scale setting',
                  studentRole: 'Synthetic scale role',
                  brief: 'Synthetic scale brief.',
                },
                facts: [],
                notes: null,
              }}::jsonb,
              ${null},
              1
            )
          `;
          if (scenarioSpec.published) {
            await tx`
              UPDATE app.scenarios
                 SET published_version_id = ${scenarioVersionId},
                     slug_locked_at = ${new Date('2026-12-20T00:00:00Z')}
               WHERE id = ${scenarioId}
            `;
          }
          for (const config of scenarioSpec.configs) {
            const configId = deterministicId(sequence++);
            await tx`
              INSERT INTO app.activity_configurations
                (id, scenario_id, activity_type, enabled, published_version_id)
              VALUES (${configId}, ${scenarioId}, ${config.activityType}, false, NULL)
            `;
            if (config.published) {
              const versionId = deterministicId(sequence++);
              await tx`
                INSERT INTO app.activity_configuration_versions
                  (id, configuration_id, version_no, sealed_at, activity_type, ai_configuration_version_id, schema_version)
                VALUES (
                  ${versionId},
                  ${configId},
                  1,
                  NULL,
                  ${config.activityType},
                  ${aiByType.get(config.activityType)!},
                  1
                )
              `;
              if (config.activityType === 'conversation') {
                await tx`
                  INSERT INTO app.conversation_configurations
                    (configuration_version_id, initiator, reference_dialogues,
                     guest_profile, student_role, meaning, rules, simulation_facts,
                     simulation_events, adaptive_prompts, objective_rules,
                     expected_outcome, inactivity_limit_ms, max_duration_ms,
                     schema_version)
                  SELECT
                    ${versionId}, initiator, reference_dialogues, guest_profile,
                    student_role, meaning, rules, simulation_facts,
                    simulation_events, adaptive_prompts, objective_rules,
                    expected_outcome, inactivity_limit_ms, max_duration_ms,
                    schema_version
                    FROM app.conversation_configurations
                   WHERE configuration_version_id = ${templateVersionByType.get('conversation')!}
                `;
              } else if (config.activityType === 'vocab_focus') {
                await tx`
                  INSERT INTO app.vocab_configurations
                    (configuration_version_id, item_count, minimum_score,
                     max_academic_attempts, selection_policy, progression_policy,
                     reference_audio_enabled, reference_audio_replay_limit,
                     schema_version)
                  SELECT
                    ${versionId}, item_count, minimum_score, max_academic_attempts,
                    selection_policy, progression_policy, reference_audio_enabled,
                    reference_audio_replay_limit, schema_version
                    FROM app.vocab_configurations
                   WHERE configuration_version_id = ${templateVersionByType.get('vocab_focus')!}
                `;
              }
              await tx`
                UPDATE app.activity_configuration_versions
                   SET sealed_at = ${new Date('2026-12-20T00:00:00Z')}
                 WHERE id = ${versionId}
              `;
              await tx`
                UPDATE app.activity_configurations
                   SET enabled = ${config.enabled},
                       published_version_id = ${versionId}
                 WHERE id = ${configId}
              `;
            } else {
              await tx`
                UPDATE app.activity_configurations
                   SET enabled = false,
                       published_version_id = NULL
                 WHERE id = ${configId}
              `;
            }
          }
        }
      }
    });
    const eligibleRows = (await sql`
      SELECT lu.slug, luv.title, luv.version_no,
             (
               SELECT count(DISTINCT s.id)::int
                 FROM app.scenarios AS s
                 JOIN app.activity_configurations AS ac
                   ON ac.scenario_id = s.id
                WHERE s.unit_id = lu.id
                  AND s.published_version_id IS NOT NULL
                  AND ac.enabled = true
                  AND ac.published_version_id IS NOT NULL
             ) AS scenario_count
        FROM app.learning_units AS lu
        JOIN app.learning_unit_versions AS luv
          ON luv.id = lu.published_version_id
       WHERE lu.published_version_id IS NOT NULL
         AND EXISTS (
           SELECT 1
             FROM app.scenarios AS s
             JOIN app.activity_configurations AS ac
               ON ac.scenario_id = s.id
            WHERE s.unit_id = lu.id
              AND s.published_version_id IS NOT NULL
              AND ac.enabled = true
              AND ac.published_version_id IS NOT NULL
         )
       ORDER BY luv.title, lu.slug
    `) as Array<{
      slug: string;
      title: string;
      version_no: number;
      scenario_count: number;
    }>;
    const [counts] = (await sql`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE published_version_id IS NOT NULL)::int AS published
        FROM app.learning_units
    `) as { total: number; published: number }[];
    const checksum = digest({
      seed: SEED,
      size,
      extra,
      eligible: eligibleRows,
    });
    const metadata = {
      seed: SEED,
      size,
      database: targetName,
      totalUnits: counts?.total ?? 0,
      publishedUnits: counts?.published ?? 0,
      eligibleUnits: eligibleRows.length,
      addedUnits: extra,
      checksum,
      lastPage: {
        pageSize: 6,
        totalPages: Math.ceil(eligibleRows.length / 6),
        lastPageSize: eligibleRows.length % 6,
      },
      sampleEligible: eligibleRows.slice(0, 10),
      emptySearchTerm: 'no-such-scale-result-zzzz',
    };
    results.push(metadata);
    writeJson(
      `${R05_EVIDENCE_DEFAULT}/scale-fixture-${label}-${size}.json`,
      metadata,
    );
    console.log(JSON.stringify(metadata));
  } finally {
    await sql.close({ timeout: 1 });
  }
}
ensureDir(R05_TEMP_ROOT);
ensureDir(R05_EVIDENCE_DEFAULT);
writeJson(`${R05_TEMP_ROOT}/scale-fixtures-${label}.json`, {
  generatedAt: new Date().toISOString(),
  seed: SEED,
  datasets: results,
});
