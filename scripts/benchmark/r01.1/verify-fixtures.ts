import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  R011_DATABASE_NAMES,
  R011_EVIDENCE_DEFAULT,
  R011_LABELS,
  assertR0DatabaseLabel,
  ensureDir,
  labelDatabaseUrl,
  R011_TEMP_ROOT,
  type R011Label,
  writeJson,
} from './lib';

const tables = [
  'learning_units',
  'learning_unit_versions',
  'scenarios',
  'scenario_versions',
  'activity_configurations',
  'activity_configuration_versions',
  'conversation_configurations',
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
] as const;

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

async function snapshotLabel(label: R011Label) {
  assertR0DatabaseLabel(label);
  const sql = new SQL(labelDatabaseUrl(label), { max: 1 });
  try {
    const available = new Set(
      (
        (await sql`
          SELECT table_name
            FROM information_schema.tables
           WHERE table_schema = 'app'
        `) as { table_name: string }[]
      ).map((row) => row.table_name),
    );
    const tableHashes: Record<string, { rows: number; hash: string }> = {};
    for (const table of tables) {
      if (!available.has(table)) continue;
      const rows = (await sql.unsafe(
        `SELECT row_to_json(t)::text AS doc FROM app."${table}" AS t ORDER BY row_to_json(t)::text`,
      )) as { doc: string }[];
      tableHashes[table] = {
        rows: rows.length,
        hash: digest(rows.map((row) => row.doc).join('\n')),
      };
    }
    const [published] = (await sql`
      SELECT count(*)::int AS units
        FROM app.learning_units
       WHERE published_version_id IS NOT NULL
    `) as { units: number }[];
    const catalogEligible = (await sql`
      SELECT lu.slug, luv.title, count(DISTINCT s.id)::int AS scenarios
        FROM app.learning_units AS lu
        JOIN app.learning_unit_versions AS luv
          ON luv.id = lu.published_version_id
        JOIN app.scenarios AS s ON s.unit_id = lu.id
        JOIN app.activity_configurations AS ac
          ON ac.scenario_id = s.id
         AND ac.enabled = true
         AND ac.published_version_id IS NOT NULL
       WHERE lu.published_version_id IS NOT NULL
         AND s.published_version_id IS NOT NULL
       GROUP BY lu.slug, luv.title
       ORDER BY lu.slug
    `) as { slug: string; title: string; scenarios: number }[];
    const accounts = (await sql`
      SELECT u.email, p.role, p.status
        FROM app.users AS u
        JOIN app.user_profiles AS p ON p.auth_user_id = u.id
       ORDER BY u.email
    `) as { email: string; role: string; status: string }[];
    const sessions = (await sql`
      SELECT ps.slug, ps.activity_type, ps.interaction_status,
             ar.status AS assessment_status
        FROM app.practice_sessions AS ps
        LEFT JOIN app.assessment_results AS ar ON ar.session_id = ps.id
       ORDER BY ps.created_at, ps.slug
    `) as {
      slug: string;
      activity_type: string;
      interaction_status: string;
      assessment_status: string | null;
    }[];
    const [banner] = (await sql`
      SELECT b.id, bt.title, b.is_active
        FROM app.banners AS b
        JOIN app.banner_translations AS bt ON bt.banner_id = b.id
       WHERE bt.locale = 'en'
       ORDER BY b.position, b.id
       LIMIT 1
    `) as { id: string; title: string; is_active: boolean }[];
    return {
      label,
      database: labelDatabaseUrl(label).replace(/\/\/.*@/, '//***@'),
      publishedUnitRows: published?.units ?? 0,
      catalogEligibleUnits: catalogEligible,
      accounts,
      tableHashes,
      sessionStates: sessions.map(
        (row) =>
          `${row.slug}:${row.activity_type}:${row.interaction_status}:${row.assessment_status ?? 'none'}`,
      ),
      banner: banner ?? null,
    };
  } finally {
    await sql.close({ timeout: 1 });
  }
}

const snapshots = await Promise.all(
  R011_LABELS.map((label) => snapshotLabel(label)),
);
const [before, after] = snapshots;
const diffs: string[] = [];
if (before!.publishedUnitRows !== 6)
  diffs.push(`before published unit rows ${before!.publishedUnitRows} != 6`);
if (after!.publishedUnitRows !== 6)
  diffs.push(`after published unit rows ${after!.publishedUnitRows} != 6`);
if (before!.catalogEligibleUnits.length !== 6)
  diffs.push(
    `before catalog eligible ${before!.catalogEligibleUnits.length} != 6`,
  );
if (after!.catalogEligibleUnits.length !== 6)
  diffs.push(
    `after catalog eligible ${after!.catalogEligibleUnits.length} != 6`,
  );
if (before!.tableHashes.length !== after!.tableHashes.length)
  diffs.push('table count mismatch');
for (const table of Object.keys(before!.tableHashes)) {
  if (
    JSON.stringify(before!.tableHashes[table]) !==
    JSON.stringify(after!.tableHashes[table])
  ) {
    diffs.push(`table hash mismatch: ${table}`);
  }
}
if (JSON.stringify(before!.accounts) !== JSON.stringify(after!.accounts))
  diffs.push('account mismatch');
if (
  JSON.stringify(before!.sessionStates) !== JSON.stringify(after!.sessionStates)
)
  diffs.push('session states mismatch');
if (
  JSON.stringify(before!.catalogEligibleUnits) !==
  JSON.stringify(after!.catalogEligibleUnits)
)
  diffs.push('catalog units mismatch');
if (
  !before!.banner?.is_active ||
  before!.banner.title !== 'R01 Synthetic Banner'
)
  diffs.push('before banner mismatch');
if (JSON.stringify(before!.banner) !== JSON.stringify(after!.banner))
  diffs.push('banner mismatch');
const fixtureBefore = JSON.parse(
  await Bun.file(path.join(R011_TEMP_ROOT, 'fixture-state-before.json')).text(),
) as {
  pollingSessionSlugs?: string[];
  browserFixtures?: unknown;
  dashboardFixtures?: unknown;
};
const report = {
  generatedAt: new Date().toISOString(),
  labels: R011_LABELS,
  databaseNames: R011_DATABASE_NAMES,
  before,
  after,
  identical: diffs.length === 0,
  diffs,
  fixtureStateParity: {
    pollingSessionSlugs: fixtureBefore.pollingSessionSlugs ?? [],
    browserFixtures: fixtureBefore.browserFixtures ?? null,
    dashboardFixtures: fixtureBefore.dashboardFixtures ?? null,
  },
};
ensureDir(R011_EVIDENCE_DEFAULT);
writeJson(path.join(R011_EVIDENCE_DEFAULT, 'fixture-parity.json'), report);
console.log(
  JSON.stringify({
    identical: report.identical,
    diffs,
    catalogUnits: before!.catalogEligibleUnits.map((unit) => unit.slug),
    tableCount: Object.keys(before!.tableHashes).length,
    rows: Object.fromEntries(
      Object.entries(before!.tableHashes).map(([key, value]) => [
        key,
        value.rows,
      ]),
    ),
  }),
);
if (!report.identical) process.exit(1);
