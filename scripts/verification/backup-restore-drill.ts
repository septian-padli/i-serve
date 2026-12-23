/**
 * P20: offline, disposable PostgreSQL + local asset backup/restore drill.
 *
 * Safety invariants:
 * - Every target URL is validated as a loopback, test-named disposable database.
 * - Source and target must be distinct databases; target must be empty before restore.
 * - Only the exact created target database and owned temp directory are cleaned.
 * - No credentials, hosts or secret values are printed or written to the report.
 */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SQL } from 'bun';
import {
  assertIsolatedTestDatabase,
  type DatabaseTarget,
} from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { registerSyntheticProvenance } from '../../src/features/conversation/synthetic-provenance';
import { createDatabaseFacade } from '../../src/infrastructure/database/client';
import { createPublishedConversationFixture } from '../../tests/conversation/helpers/sealed-fixture';

export const DRILL_TARGET_DATABASE = 'iserve_r5_h4_restore_test';
export const DRILL_ALLOWED_PORT = '5601';

export interface DrillSourceConfig {
  sourceUrl: string;
  targetUrl: string;
  devUrl?: string;
  container?: string;
  allowedPort?: string;
  allowedTargetDatabase?: string;
}

export interface AssetInventoryEntry {
  objectKey: string;
  intendedState: 'present' | 'missing' | 'corrupted';
  contentType: string;
  byteSize: number;
  sha256: string;
  assetKind: 'image' | 'activity_question_audio';
}

export interface AssetInventory {
  generatedAt: string;
  entryCount: number;
  entries: AssetInventoryEntry[];
  orphanObjectKeys: string[];
  corruptionScenario: { objectKey: string; actualSha256: string } | null;
}

export interface DrillReport {
  status: 'pass' | 'fail';
  startedAt: string;
  durationsMs: {
    fixture: number;
    dump: number;
    restore: number;
    verification: number;
    total: number;
  };
  method: string;
  sourceDatabase: string;
  targetDatabase: string;
  tableCounts: Record<string, number>;
  verified: string[];
  assetVerification: {
    expected: number;
    matched: number;
    missingDetected: number;
    corruptedDetected: number;
    orphanDryRun: number;
  };
  restoreFailureDiagnostic: string;
  cleanup: { tempDirectoryRemoved: boolean; targetDatabaseDropped: boolean };
  error?: string;
}

const CORE_TABLES = [
  'app.users',
  'app.user_profiles',
  'app.learning_units',
  'app.learning_unit_versions',
  'app.scenarios',
  'app.scenario_versions',
  'app.activity_configurations',
  'app.activity_configuration_versions',
  'app.rubric_versions',
  'app.rubric_criteria',
  'app.ai_configuration_versions',
  'app.synthetic_provenance',
  'app.learning_assets',
  'app.practice_sessions',
  'app.assessment_results',
  'app.assessment_dimension_results',
  'app.temporary_evidence_refs',
  'app.audio_orphan_objects',
  'drizzle.__drizzle_migrations',
] as const;

export class DisposableTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DisposableTargetError';
  }
}

/**
 * Pure guard: both URLs must resolve to loopback, test-named databases, and
 * the target must be the exact disposable database inside the allowed port.
 */
export function assertDisposableDrillTargets(
  sourceUrl: string,
  targetUrl: string,
  config: {
    devUrl?: string;
    allowedPort?: string;
    allowedTargetDatabase?: string;
  } = {},
): { source: DatabaseTarget; target: DatabaseTarget } {
  const source = assertIsolatedTestDatabase(sourceUrl, config.devUrl);
  const target = assertIsolatedTestDatabase(targetUrl, config.devUrl);
  const allowedPort = config.allowedPort ?? DRILL_ALLOWED_PORT;
  const allowedTargetDatabase =
    config.allowedTargetDatabase ?? DRILL_TARGET_DATABASE;

  if (source.host !== 'loopback' || target.host !== 'loopback') {
    throw new DisposableTargetError('Drill requires loopback hosts only');
  }
  if (source.port !== allowedPort || target.port !== allowedPort) {
    throw new DisposableTargetError(
      `Drill requires port ${allowedPort} only`,
    );
  }
  if (
    target.database !== allowedTargetDatabase ||
    source.database === target.database
  ) {
    throw new DisposableTargetError(
      'Drill target must be the distinct named disposable database',
    );
  }
  if (!/^[a-z_][a-z0-9_]*$/.test(target.database)) {
    throw new DisposableTargetError(
      'Drill target database name must be a plain SQL identifier',
    );
  }
  return { source, target };
}

/** Pure guard: a cleanup path must live inside the owned temp root prefix. */
export function isOwnedTempPath(path: string, ownedTempRoot: string): boolean {
  const resolvedRoot = resolve(ownedTempRoot);
  const resolvedPath = resolve(path);
  return (
    resolvedPath.startsWith(resolvedRoot + '/') &&
    resolvedPath !== resolvedRoot &&
    !resolvedPath.includes('..')
  );
}

export function computeSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function parseUrlForContainer(url: string): { user: string; database: string } {
  const parsed = new URL(url);
  return {
    user: decodeURIComponent(parsed.username),
    database: decodeURIComponent(parsed.pathname.replace(/^\/+/, '')),
  };
}

async function runCommand(
  command: string,
  args: string[],
  options: { stdin?: Uint8Array; captureError?: boolean } = {},
): Promise<{ stdout: Uint8Array; stderr: Uint8Array; exitCode: number }> {
  const { promise, resolve: resolvePromise, reject: rejectPromise } =
    Promise.withResolvers<{
      stdout: Uint8Array;
      stderr: Uint8Array;
      exitCode: number;
    }>();
  const child = spawn(command, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];
  child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
  child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
  child.stdin.on('error', () => {
    // The child may exit before reading stdin; close decides the result.
  });
  child.on('error', rejectPromise);
  child.on('close', (code) => {
    resolvePromise({
      stdout: Buffer.concat(stdoutChunks),
      stderr: Buffer.concat(stderrChunks),
      exitCode: code ?? 1,
    });
  });
  if (options.stdin) child.stdin.end(options.stdin);
  else child.stdin.end();
  return promise;
}

/** Redacts connection strings and passwords from command diagnostics. */
export function sanitizeDiagnostic(text: string, secrets: readonly string[]): string {
  let result = text;
  const ordered = [...secrets]
    .filter((secret) => secret.length > 0)
    .sort((a, b) => b.length - a.length);
  for (const secret of ordered) {
    result = result.split(secret).join('[REDACTED]');
  }
  return result.replace(
    /postgres(?:ql)?:\/\/[^\s'"`]+/gi,
    'postgresql://[REDACTED]',
  );
}

function localPgTool(
  tool: 'pg_dump' | 'pg_restore' | 'psql' | 'createdb' | 'dropdb',
  container: string,
): { command: string; args: (extra: string[]) => string[] } {
  return {
    command: 'docker',
    args: (extra: string[]) => ['exec', '-i', container, tool, ...extra],
  };
}

async function containerDatabaseSql(
  container: string,
  user: string,
  database: string,
  statement: string,
): Promise<string> {
  const psql = localPgTool('psql', container);
  const result = await runCommand(psql.command, [
    ...psql.args(['-U', user, '-d', database, '-Atc', statement]),
  ]);
  if (result.exitCode !== 0) {
    throw new Error(`Disposable database SQL failed: ${Buffer.from(result.stderr).toString()}`);
  }
  return Buffer.from(result.stdout).toString().trim();
}

function assertPlainSqlIdentifier(identifier: string): void {
  if (!/^[a-z_][a-z0-9_]*$/.test(identifier)) {
    throw new DisposableTargetError(
      'Disposable database name must be a plain SQL identifier',
    );
  }
}

async function createEmptyDisposableTarget(
  container: string,
  user: string,
  targetDatabase: string,
): Promise<void> {
  assertPlainSqlIdentifier(targetDatabase);
  const exists = await containerDatabaseSql(
    container,
    user,
    'postgres',
    `SELECT 1 FROM pg_database WHERE datname = '${targetDatabase}'`,
  );
  if (exists === '1') {
    throw new DisposableTargetError(
      'Target database already exists; refusing to restore over an existing database',
    );
  }
  const createdb = localPgTool('createdb', container);
  const result = await runCommand(
    createdb.command,
    createdb.args(['-U', user, targetDatabase]),
  );
  if (result.exitCode !== 0) {
    throw new Error(`Failed to create disposable target database: ${Buffer.from(result.stderr).toString()}`);
  }
}

async function dropOwnedDisposableTarget(
  container: string,
  user: string,
  targetDatabase: string,
): Promise<boolean> {
  assertPlainSqlIdentifier(targetDatabase);
  const dropdb = localPgTool('dropdb', container);
  const result = await runCommand(
    dropdb.command,
    dropdb.args(['-U', user, '--if-exists', targetDatabase]),
  );
  return result.exitCode === 0;
}

async function dumpSource(
  container: string,
  user: string,
  database: string,
  file: string,
): Promise<void> {
  const pgDump = localPgTool('pg_dump', container);
  const result = await runCommand(pgDump.command, [
    ...pgDump.args([
      '-U',
      user,
      '-d',
      database,
      '--format=custom',
      '--no-owner',
      '--no-acl',
    ]),
  ]);
  if (result.exitCode !== 0) {
    throw new Error(`pg_dump failed: ${Buffer.from(result.stderr).toString()}`);
  }
  await writeFile(file, result.stdout);
}

async function restoreTarget(
  container: string,
  user: string,
  database: string,
  dumpBytes: Uint8Array,
): Promise<{ exitCode: number; diagnostic: string }> {
  const pgRestore = localPgTool('pg_restore', container);
  const result = await runCommand(
    pgRestore.command,
    pgRestore.args([
      '-U',
      user,
      '-d',
      database,
      '--no-owner',
      '--no-acl',
      '--exit-on-error',
    ]),
    { stdin: dumpBytes },
  );
  return {
    exitCode: result.exitCode,
    diagnostic: Buffer.from(result.stderr).toString().slice(0, 4000),
  };
}

async function readTableCounts(
  url: string,
): Promise<Record<string, number>> {
  const sql = new SQL(url, { max: 2 });
  try {
    const counts: Record<string, number> = {};
    for (const table of CORE_TABLES) {
      const [schema, name] = table.split('.');
      const rows = await sql.unsafe(
        `SELECT count(*)::int AS n FROM "${schema}"."${name}"`,
      );
      counts[table] = Number(rows[0]?.n ?? 0);
    }
    return counts;
  } finally {
    await sql.close();
  }
}

function syntheticAssetBytes(label: string, seed: number): Uint8Array {
  const bytes = new Uint8Array(192 + label.length);
  bytes.set(Buffer.from(`[SYNTHETIC] ${label}`));
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = (bytes[index] + seed * 31 + index * 7) & 0xff;
  }
  return bytes;
}

/**
 * Deterministic synthetic fixture in the disposable source DB: users,
 * unit -> scenario -> sealed conversation config -> rubric/AI versions,
 * provenance, ready learning assets with local SHA-256 inventory, practice
 * sessions, and terminal assessment results (completed, withheld, failed).
 */
export async function seedDeterministicFixture(
  sourceUrl: string,
  assetDirectory: string,
): Promise<{
  inventory: AssetInventory;
  sessionIds: string[];
  resultIds: string[];
  provenanceIds: string[];
  assetIds: string[];
}> {
  const sql = new SQL(sourceUrl, { max: 4 });
  try {
    await sql`DROP SCHEMA IF EXISTS app CASCADE`;
    await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
    await runMigrations(sourceUrl);

    const [student] = await sql`
      INSERT INTO app.users ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
      VALUES (${Bun.randomUUIDv7()}, '[SYNTHETIC] Drill Student', 'drill-student-1@example.test', true,
              now() - interval '30 minutes', now() - interval '30 minutes')
      RETURNING id
    `;
    const [studentProfile] = await sql`
      INSERT INTO app.user_profiles (auth_user_id, slug, role, status)
      VALUES (${student.id}, 'usr-drillstudent0000000000000001', 'student', 'active')
      RETURNING id
    `;
    const [lecturer] = await sql`
      INSERT INTO app.users ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
      VALUES (${Bun.randomUUIDv7()}, '[SYNTHETIC] Drill Lecturer', 'drill-lecturer-1@example.test', true,
              now() - interval '30 minutes', now() - interval '30 minutes')
      RETURNING id
    `;
    const [lecturerProfile] = await sql`
      INSERT INTO app.user_profiles (auth_user_id, slug, role, status)
      VALUES (${lecturer.id}, 'usr-drilllecturer0000000000000001', 'lecturer', 'active')
      RETURNING id
    `;

    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      enabled: true,
      publishUnit: true,
      initiator: 'ai',
    });
    const db = createDatabaseFacade(sql, sourceUrl);
    const provenance = await registerSyntheticProvenance(db, {
      activityType: 'conversation',
      unitVersionId: fixture.unitVersionId,
      scenarioVersionId: fixture.scenarioVersionId,
      configurationVersionId: fixture.configurationVersionId,
      aiConfigurationVersionId: fixture.aiConfigurationVersionId,
      rubricVersionId: fixture.rubricVersionId,
      registeredBy: 'server:run5-h4-drill',
    });

    const entries: AssetInventoryEntry[] = [];
    const assetIds: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const key = `drill/synthetic-asset-${index + 1}.bin`;
      const bytes = syntheticAssetBytes(`asset-${index + 1}`, index + 1);
      const sha256 = computeSha256(bytes);
      await writeFile(join(assetDirectory, `asset-${index + 1}.bin`), bytes);
      const [asset] = await sql`
        INSERT INTO app.learning_assets
          (object_key, kind, content_type, byte_size, sha256, state,
           verified_at, source_digest, ai_configuration_version_id,
           generation_metadata, created_by)
        VALUES (
          ${key}, ${index === 0 ? 'image' : 'activity_question_audio'},
          'application/octet-stream', ${bytes.length}, ${sha256}, 'ready',
          now(),
          ${index === 0 ? null : sha256},
          ${fixture.aiConfigurationVersionId},
          ${index === 0 ? null : { provider: 'synthetic', voice: 'synthetic' }}::jsonb,
          ${lecturerProfile.id}
        )
        RETURNING id
      `;
      assetIds.push(asset.id);
      entries.push({
        objectKey: key,
        intendedState: 'present',
        contentType: 'application/octet-stream',
        byteSize: bytes.length,
        sha256,
        assetKind: index === 0 ? 'image' : 'activity_question_audio',
      });
    }
    // One intentionally missing object and one intentionally corrupted object.
    const missingKey = 'drill/synthetic-asset-missing.bin';
    const missingBytes = syntheticAssetBytes('asset-missing', 4);
    const [missingAsset] = await sql`
      INSERT INTO app.learning_assets
        (object_key, kind, content_type, byte_size, sha256, state,
         verified_at, ai_configuration_version_id, created_by)
      VALUES (
        ${missingKey}, 'image', 'application/octet-stream',
        ${missingBytes.length}, ${computeSha256(missingBytes)}, 'ready',
        now(), ${fixture.aiConfigurationVersionId}, ${lecturerProfile.id}
      )
      RETURNING id
    `;
    assetIds.push(missingAsset.id);
    entries.push({
      objectKey: missingKey,
      intendedState: 'missing',
      contentType: 'application/octet-stream',
      byteSize: missingBytes.length,
      sha256: computeSha256(missingBytes),
      assetKind: 'image',
    });

    const corruptKey = 'drill/synthetic-asset-corrupted.bin';
    const corruptExpected = syntheticAssetBytes('asset-corrupted', 5);
    await writeFile(
      join(assetDirectory, 'asset-corrupted.bin'),
      Buffer.from('corrupted synthetic payload'),
    );
    const [corruptAsset] = await sql`
      INSERT INTO app.learning_assets
        (object_key, kind, content_type, byte_size, sha256, state,
         verified_at, source_digest, ai_configuration_version_id,
         generation_metadata, created_by)
      VALUES (
        ${corruptKey}, 'activity_question_audio', 'application/octet-stream',
        ${corruptExpected.length}, ${computeSha256(corruptExpected)}, 'ready',
        now(), ${computeSha256(corruptExpected)},
        ${fixture.aiConfigurationVersionId},
        ${{ provider: 'synthetic', voice: 'synthetic' }}::jsonb,
        ${lecturerProfile.id}
      )
      RETURNING id
    `;
    assetIds.push(corruptAsset.id);
    entries.push({
      objectKey: corruptKey,
      intendedState: 'corrupted',
      contentType: 'application/octet-stream',
      byteSize: corruptExpected.length,
      sha256: computeSha256(corruptExpected),
      assetKind: 'activity_question_audio',
    });

    const orphanObjectKeys = [
      'drill/orphan-only-1.bin',
      'drill/orphan-only-2.bin',
    ];
    for (let index = 0; index < orphanObjectKeys.length; index += 1) {
      const bytes = syntheticAssetBytes(`orphan-${index}`, 10 + index);
      await writeFile(join(assetDirectory, `orphan-${index + 1}.bin`), bytes);
    }

    const sessionIds: string[] = [];
    const resultIds: string[] = [];
    const terminalStates: Array<{
      status: 'completed' | 'withheld' | 'failed';
      feedbackStatus: 'completed' | 'not_applicable' | 'failed';
      finalScore: string | null;
      weightedMean: string | null;
      cefrLevel: string | null;
      feedback: string | null;
      failureCode: string | null;
    }> = [
      {
        status: 'completed',
        feedbackStatus: 'completed',
        finalScore: '72.000000000000',
        weightedMean: '4.320000000000',
        cefrLevel: 'B1',
        feedback: '[SYNTHETIC] Drill feedback.',
        failureCode: null,
      },
      {
        status: 'withheld',
        feedbackStatus: 'not_applicable',
        finalScore: null,
        weightedMean: null,
        cefrLevel: null,
        feedback: null,
        failureCode: null,
      },
      {
        status: 'failed',
        feedbackStatus: 'failed',
        finalScore: null,
        weightedMean: null,
        cefrLevel: null,
        feedback: null,
        failureCode: 'EVALUATOR_PROVIDER_ERROR',
      },
    ];

    for (const [index, terminal] of terminalStates.entries()) {
      const ids = await sql.begin(async (tx) => {
        const [session] = await tx`
          INSERT INTO app.practice_sessions
            (id, student_id, slug, unit_version_id, scenario_version_id,
             activity_configuration_version_id, activity_type,
             ai_configuration_version_id, creation_key, interaction_status,
             end_reason, started_at, ended_at, synthetic, created_at, updated_at)
          VALUES (
            ${Bun.randomUUIDv7()}, ${studentProfile.id}, ${`ses-drillsession000000000000000${index + 1}`},
            ${fixture.unitVersionId}, ${fixture.scenarioVersionId},
            ${fixture.configurationVersionId}, 'conversation',
            ${fixture.aiConfigurationVersionId}, ${`drill-key-${index + 1}`},
            'finished', 'objectives_met', now() - interval '10 minutes', now(), true,
            now() - interval '20 minutes', now()
          )
          RETURNING id
        `;
        await tx`
          INSERT INTO app.conversation_sessions
            (session_id, objective_outcomes, student_turn_count)
          VALUES (${session.id}, '{}'::jsonb, 2)
        `;
        await tx`
          INSERT INTO app.temporary_evidence_refs
            (session_id, kind, locator, state, expires_at)
          VALUES (${session.id}, 'student_audio', ${`evidence/drill-${index + 1}.pcm`},
                  'pending', now() + interval '1 hour')
        `;
        const [result] = await tx`
          INSERT INTO app.assessment_results
            (id, session_id, rubric_version_id, ai_configuration_version_id,
             status, final_score, weighted_mean, cefr_level,
             feedback_status, feedback, feedback_language,
             assessed_at, feedback_at, failure_code, processing_revision,
             statistics_revision, statistics_revision_at, score_details)
          VALUES (
            ${Bun.randomUUIDv7()}, ${session.id}, ${fixture.rubricVersionId},
            ${fixture.aiConfigurationVersionId}, ${terminal.status},
            ${terminal.finalScore}, ${terminal.weightedMean}, ${terminal.cefrLevel},
            ${terminal.feedbackStatus}, ${terminal.feedback},
            ${terminal.feedback ? 'en' : null},
            now(), now(), ${terminal.failureCode}, 1,
            nextval('app.assessment_statistics_revision_seq'),
            statement_timestamp(), ${{ formulaKey: 'cefr-weighted-v1', synthetic: true }}::jsonb
          )
          RETURNING id
        `;
        return { sessionId: session.id as string, resultId: result.id as string };
      });
      sessionIds.push(ids.sessionId);
      resultIds.push(ids.resultId);
    }

    const [orphan] = await sql`
      INSERT INTO app.audio_orphan_objects
        (object_key, asset_id, kind, state, cleanup_attempts)
      VALUES ('tts/questions/drill-orphan.mp3', ${assetIds[1]}, 'activity_question_audio', 'pending', 0)
      RETURNING id
    `;
    expectUuid(orphan.id, 'audio_orphan_objects.id');

    const inventory: AssetInventory = {
      generatedAt: '2026-12-24T00:00:00.000Z',
      entryCount: entries.length,
      entries,
      orphanObjectKeys,
      corruptionScenario: {
        objectKey: corruptKey,
        actualSha256: computeSha256(
          await readFile(join(assetDirectory, 'asset-corrupted.bin')),
        ),
      },
    };
    await writeFile(
      join(assetDirectory, 'asset-inventory.json'),
      JSON.stringify(inventory, null, 2),
    );
    return {
      inventory,
      sessionIds,
      resultIds,
      provenanceIds: [provenance.id],
      assetIds,
    };
  } finally {
    await sql.close();
  }
}

function expectUuid(value: string, label: string): void {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      value,
    )
  ) {
    throw new Error(`Invalid UUIDv7 for ${label}`);
  }
}

/** Pure asset reconciliation: hash inventory against local disposable files. */
export function reconcileAssetInventory(
  inventory: AssetInventory,
  files: ReadonlyMap<string, Uint8Array>,
): {
  expected: number;
  matched: number;
  missingDetected: number;
  corruptedDetected: number;
  orphanDryRun: string[];
  failures: Array<{ objectKey: string; reason: 'missing' | 'corrupted' }>;
} {
  let matched = 0;
  let missingDetected = 0;
  let corruptedDetected = 0;
  const failures: Array<{ objectKey: string; reason: 'missing' | 'corrupted' }> =
    [];
  for (const entry of inventory.entries) {
    const bytes = files.get(entry.objectKey);
    if (!bytes) {
      missingDetected += 1;
      failures.push({ objectKey: entry.objectKey, reason: 'missing' });
      continue;
    }
    if (
      bytes.length !== entry.byteSize ||
      computeSha256(bytes) !== entry.sha256
    ) {
      corruptedDetected += 1;
      failures.push({ objectKey: entry.objectKey, reason: 'corrupted' });
      continue;
    }
    matched += 1;
  }
  const knownKeys = new Set(inventory.entries.map((entry) => entry.objectKey));
  const orphanDryRun = [...files.keys()].filter((key) => !knownKeys.has(key));
  return {
    expected: inventory.entries.length,
    matched,
    missingDetected,
    corruptedDetected,
    orphanDryRun,
    failures,
  };
}

async function loadLocalAssetFiles(
  directory: string,
  inventory: AssetInventory,
): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  const byFilename = new Map<string, string>();
  inventory.entries.forEach((entry, index) => {
    if (index < 3) {
      byFilename.set(`asset-${index + 1}.bin`, entry.objectKey);
    } else if (entry.intendedState === 'missing') {
      byFilename.set('asset-missing.bin', entry.objectKey);
    } else {
      byFilename.set('asset-corrupted.bin', entry.objectKey);
    }
  });
  inventory.orphanObjectKeys.forEach((key, index) => {
    byFilename.set(`orphan-${index + 1}.bin`, key);
  });
  for (const [filename, key] of byFilename.entries()) {
    const path = join(directory, filename);
    try {
      files.set(key, await readFile(path));
    } catch {
      // An intentionally missing asset is reported by reconciliation.
    }
  }
  return files;
}

async function verifyRestoredIntegrity(
  targetUrl: string,
  expected: {
    sourceCounts: Record<string, number>;
    sessionIds: string[];
    resultIds: string[];
    provenanceIds: string[];
    assetIds: string[];
  },
): Promise<string[]> {
  const sql = new SQL(targetUrl, { max: 2 });
  const verified: string[] = [];
  try {
    const targetCounts = await readTableCounts(targetUrl);
    for (const [table, count] of Object.entries(expected.sourceCounts)) {
      if (targetCounts[table] !== count) {
        throw new Error(`Table count mismatch for ${table}`);
      }
    }
    verified.push(`table_counts_equal(${CORE_TABLES.length})`);

    const [migrations] = await sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`;
    if (Number(migrations.n) < 1) throw new Error('Migrations missing in target');
    verified.push('drizzle_migrations_present');

    const [referential] = await sql`
      SELECT
        (SELECT count(*)::int FROM app.assessment_results ar
           LEFT JOIN app.practice_sessions ps ON ps.id = ar.session_id
          WHERE ps.id IS NULL) AS orphan_results,
        (SELECT count(*)::int FROM app.rubric_criteria rc
           LEFT JOIN app.rubric_versions rv ON rv.id = rc.rubric_version_id
          WHERE rv.id IS NULL) AS orphan_criteria,
        (SELECT count(*)::int FROM app.learning_assets la
           LEFT JOIN app.ai_configuration_versions ac ON ac.id = la.ai_configuration_version_id
          WHERE ac.id IS NULL) AS orphan_assets
    `;
    if (
      Number(referential.orphan_results) !== 0 ||
      Number(referential.orphan_criteria) !== 0 ||
      Number(referential.orphan_assets) !== 0
    ) {
      throw new Error('Referential integrity check failed');
    }
    verified.push('referential_integrity');

    const [associations] = await sql`
      SELECT count(*)::int AS n
        FROM app.assessment_results ar
        JOIN app.practice_sessions ps ON ps.id = ar.session_id
        JOIN app.ai_configuration_versions ac ON ac.id = ar.ai_configuration_version_id
        JOIN app.rubric_versions rv ON rv.id = ar.rubric_version_id
       WHERE ar.status IN ('completed', 'withheld', 'failed')
         AND ar.assessed_at IS NOT NULL
    `;
    if (Number(associations.n) !== expected.resultIds.length) {
      throw new Error('Rubric/content version association mismatch');
    }
    verified.push('rubric_content_version_associations');

    const terminalRows = await sql`
      SELECT status, feedback_status, failure_code, assessed_at
        FROM app.assessment_results ORDER BY status
    `;
    const statuses = terminalRows
      .map((row: Record<string, unknown>) => String(row.status))
      .sort();
    if (
      statuses.join(',') !== 'completed,failed,withheld' ||
      terminalRows.some((row: Record<string, unknown>) => row.assessed_at === null)
    ) {
      throw new Error('Terminal assessment states not preserved');
    }
    verified.push('terminal_assessment_states');

    const provenanceRows = await sql`
      SELECT sp.id, sp.registration_source, sp.registered_by, sp.bundle_digest
        FROM app.synthetic_provenance sp
       WHERE sp.id::text = ANY(string_to_array(${expected.provenanceIds.join(',')}, ','))
    `;
    if (provenanceRows.length !== expected.provenanceIds.length) {
      throw new Error('Synthetic provenance rows not preserved');
    }
    if (
      provenanceRows.some(
        (row: Record<string, unknown>) =>
          row.registration_source !== 'trusted_fixture_registration' ||
          row.registered_by !== 'server:test-fixture',
      )
    ) {
      throw new Error('Synthetic provenance metadata changed');
    }
    verified.push('synthetic_provenance');

    const assetRows = await sql`
      SELECT object_key, sha256, byte_size, state
        FROM app.learning_assets
       WHERE id::text = ANY(string_to_array(${expected.assetIds.join(',')}, ','))
    `;
    if (assetRows.length !== expected.assetIds.length) {
      throw new Error('Learning asset rows not preserved');
    }
    verified.push('asset_object_references');
    return verified;
  } finally {
    await sql.close();
  }
}

/**
 * Runs the complete offline drill on disposable local resources. The caller is
 * responsible for supplying explicit test-named source/target URLs and a local
 * Docker container running PostgreSQL 18.
 */
export async function runBackupRestoreDrill(
  config: DrillSourceConfig,
): Promise<DrillReport> {
  const startedAt = new Date();
  const container =
    config.container ??
    process.env.DRILL_PG_CONTAINER ??
    'iserve-testenv-t1-e6e299e1-postgres-1';
  const { source, target } = assertDisposableDrillTargets(
    config.sourceUrl,
    config.targetUrl,
    config,
  );
  const sourceCreds = parseUrlForContainer(config.sourceUrl);
  const targetCreds = parseUrlForContainer(config.targetUrl);
  if (sourceCreds.user !== targetCreds.user) {
    throw new DisposableTargetError('Source and target must share one local role');
  }
  const user = sourceCreds.user;
  const secrets = [
    new URL(config.sourceUrl).password,
    new URL(config.targetUrl).password,
  ].filter(Boolean);

  const tempRoot = await mkdtemp(join(tmpdir(), 'iserve-r5-h4-drill-'));
  const dumpFile = join(tempRoot, 'source.dump');
  const assetDirectory = join(tempRoot, 'assets');
  await mkdir(assetDirectory, { recursive: true });

  let targetCreated = false;
  let tempRemoved = false;
  const report: DrillReport = {
    status: 'fail',
    startedAt: startedAt.toISOString(),
    durationsMs: { fixture: 0, dump: 0, restore: 0, verification: 0, total: 0 },
    method: 'local Docker postgres:18.3-trixie pg_dump/pg_restore (no pull)',
    sourceDatabase: source.database,
    targetDatabase: target.database,
    tableCounts: {},
    verified: [],
    assetVerification: {
      expected: 0,
      matched: 0,
      missingDetected: 0,
      corruptedDetected: 0,
      orphanDryRun: 0,
    },
    restoreFailureDiagnostic: '',
    cleanup: { tempDirectoryRemoved: false, targetDatabaseDropped: false },
  };

  try {
    const fixtureStart = Date.now();
    const seeded = await seedDeterministicFixture(
      config.sourceUrl,
      assetDirectory,
    );
    report.durationsMs.fixture = Date.now() - fixtureStart;
    const sourceCounts = await readTableCounts(config.sourceUrl);
    report.tableCounts = sourceCounts;

    const dumpStart = Date.now();
    await dumpSource(container, user, source.database, dumpFile);
    const dumpBytes = await readFile(dumpFile);
    report.durationsMs.dump = Date.now() - dumpStart;

    const restoreStart = Date.now();
    await createEmptyDisposableTarget(container, user, target.database);
    targetCreated = true;
    const restoreResult = await restoreTarget(
      container,
      user,
      target.database,
      dumpBytes,
    );
    report.durationsMs.restore = Date.now() - restoreStart;
    report.restoreFailureDiagnostic = sanitizeDiagnostic(
      restoreResult.diagnostic || `pg_restore exit=${restoreResult.exitCode}`,
      secrets,
    );
    if (restoreResult.exitCode !== 0) {
      throw new Error('Restore failed; see restoreFailureDiagnostic');
    }

    const verifyStart = Date.now();
    report.verified = await verifyRestoredIntegrity(config.targetUrl, {
      sourceCounts,
      ...seeded,
    });
    const files = await loadLocalAssetFiles(assetDirectory, seeded.inventory);
    const assets = reconcileAssetInventory(seeded.inventory, files);
    report.assetVerification = {
      expected: assets.expected,
      matched: assets.matched,
      missingDetected: assets.missingDetected,
      corruptedDetected: assets.corruptedDetected,
      orphanDryRun: assets.orphanDryRun.length,
    };
    const failures = new Set(assets.failures.map((item) => item.reason));
    if (
      assets.matched !== 3 ||
      !failures.has('missing') ||
      !failures.has('corrupted') ||
      assets.orphanDryRun.length !== seeded.inventory.orphanObjectKeys.length
    ) {
      throw new Error('Asset reconciliation detected unexpected state');
    }
    report.verified.push('asset_checksums_missing_corrupted_orphans');
    report.durationsMs.verification = Date.now() - verifyStart;
    report.status = 'pass';
  } catch (error) {
    report.error = sanitizeDiagnostic(
      error instanceof Error ? error.message : String(error),
      secrets,
    );
  } finally {
    if (targetCreated) {
      report.cleanup.targetDatabaseDropped =
        await dropOwnedDisposableTarget(container, user, target.database);
    }
    if (isOwnedTempPath(tempRoot, tmpdir())) {
      await rm(tempRoot, { recursive: true, force: true });
      tempRemoved = true;
    }
    report.cleanup.tempDirectoryRemoved = tempRemoved;
    report.durationsMs.total = Date.now() - startedAt.getTime();
  }
  return report;
}

export function writeDrillEvidence(
  path: string,
  report: DrillReport,
): Promise<void> {
  return writeFile(path, JSON.stringify(report, null, 2) + '\n');
}

if (import.meta.main) {
  const sourceUrl = process.env.TEST_DATABASE_URL;
  const targetUrl = process.env.DRILL_TARGET_DATABASE_URL;
  try {
    if (!sourceUrl || !targetUrl) {
      throw new Error(
        'TEST_DATABASE_URL and DRILL_TARGET_DATABASE_URL are required',
      );
    }
    let sourcePort: string | undefined;
    try {
      sourcePort = new URL(sourceUrl).port || '5432';
    } catch {
      sourcePort = undefined;
    }
    const report = await runBackupRestoreDrill({
      sourceUrl,
      targetUrl,
      devUrl: process.env.DATABASE_URL,
      allowedPort: process.env.DRILL_ALLOWED_PORT ?? sourcePort,
      container: process.env.DRILL_PG_CONTAINER,
    });
    console.log(JSON.stringify(report, null, 2));
    if (report.status !== 'pass') process.exitCode = 1;
  } catch (error) {
    const secrets = [sourceUrl, targetUrl].flatMap((value) => {
      if (!value) return [];
      try {
        const password = new URL(value).password;
        return password ? [password] : [];
      } catch {
        return [];
      }
    });
    console.log(
      JSON.stringify(
        {
          status: 'fail',
          error: sanitizeDiagnostic(
            error instanceof Error ? error.message : String(error),
            secrets,
          ),
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  }
}
