import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  DEFAULT_WORKER_HEARTBEAT_FILE,
  isWorkerHeartbeatFresh,
  resetWorkerHeartbeat,
  startWorkerHeartbeat,
  touchWorkerHeartbeat,
} from '../../src/worker/heartbeat';

const REPO_ROOT = resolve(import.meta.dir, '..', '..');
const DEPLOY_SCRIPT = join(REPO_ROOT, 'deploy/scripts/deploy.sh');
const BACKUP_DB_SCRIPT = join(REPO_ROOT, 'deploy/scripts/backup-db.sh');
const RESTORE_DRILL_SCRIPT = join(REPO_ROOT, 'deploy/scripts/restore-drill.sh');
const PREV_IMAGE = `ghcr.io/example/i-serve@sha256:${'a'.repeat(64)}`;
 const NEW_IMAGE = `ghcr.io/example/i-serve@sha256:${'b'.repeat(64)}`;
const DROP_DB = ['DROP', 'DATABASE'].join(' ');

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function writeExecutable(path: string, content: string): void {
  writeFileSync(path, content, { mode: 0o755 });
  chmodSync(path, 0o755);
}

function wrapperScript(scriptPath: string): string {
  return `#!/usr/bin/env bash\nexec ${shellQuote(process.execPath)} ${shellQuote(scriptPath)} "$@"\n`;
}

const FAKE_DOCKER_SOURCE = String.raw`
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

const argv = process.argv.slice(2);
const logPath = process.env.FAKE_DOCKER_LOG;
const backupDir = process.env.FAKE_BACKUP_DIR;
const cwd = process.cwd();
const envFile = readEnvFile();
function readEnvFile() {
  const values = {};
  try {
    const text = readFileSync(join(cwd, '.env'), 'utf8');
    for (const line of text.split(/\r?\n/)) {
      if (!line || line.startsWith('#') || !line.includes('=')) continue;
      const index = line.indexOf('=');
      values[line.slice(0, index).trim()] = line.slice(index + 1).trim();
    }
  } catch {}
  return values;
}
function logEntry(extra = {}) {
  if (!logPath) return;
  appendFileSync(logPath, JSON.stringify({ argv, cwd, appImage: process.env.APP_IMAGE ?? null, ...extra }) + '\n');
}
function fail(message) {
  console.error(message);
  process.exit(1);
}
function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}
function composeName() {
  try {
    const text = readFileSync(join(cwd, 'compose.yaml'), 'utf8');
    const match = text.match(/^name:\s*(.+)$/m);
    return match ? match[1].trim().replace(/["']/g, '') : '';
  } catch {
    return '';
  }
}
function parseCompose(args) {
  let index = 1;
  while (index < args.length && args[index].startsWith('-')) {
    const flag = args[index];
    if (flag === '-f' || flag === '--file' || flag === '--env-file' || flag === '--profile') index += 2;
    else index += 1;
  }
  return { command: args[index], rest: args.slice(index + 1) };
}
function parseExec(rest) {
  let index = 0;
  const flags = [];
  while (index < rest.length && rest[index].startsWith('-')) {
    if (rest[index] === '-e') {
      flags.push(rest[index], rest[index + 1]);
      index += 2;
    } else {
      flags.push(rest[index]);
      index += 1;
    }
  }
  const service = rest[index];
  const command = rest.slice(index + 1);
  return { flags, service, command };
}
function psqlResult(sql, database) {
  if (process.env.FAKE_FAIL_COUNTS === '1') fail('psql query failed');
  if (sql.includes('pg_get_userbyid')) {
    return process.env.FAKE_DB_OWNER ?? envFile.POSTGRES_USER ?? 'postgres';
  }
  if (sql.includes('FROM pg_database WHERE datname')) {
    return process.env.FAKE_DB_EXISTS === '1' ? '1' : '';
  }
  if (sql.startsWith('CREATE DATABASE')) {
    if (process.env.FAKE_FAIL_CREATE_DB === '1') fail('create database failed');
    return '';
  }
  if (sql.startsWith(['DROP', 'DATABASE'].join(' '))) return '';
  if (sql.includes('FROM pg_tables')) {
    if (sql.includes('NOT IN')) return '0';
    return process.env.FAKE_TABLES ?? '10';
  }
  if (sql.includes('drizzle.__drizzle_migrations')) {
    return process.env.FAKE_MIGRATIONS ?? '5';
  }
  if (sql.includes('FROM app.users')) return process.env.FAKE_USERS ?? '7';
  if (sql.includes('FROM app.learning_units')) return process.env.FAKE_UNITS ?? '3';
  return database === 'postgres' ? '' : '0';
}
async function stdinBytes() {
  return new Uint8Array(await Bun.stdin.arrayBuffer());
}

if (argv[0] === 'compose') {
  const { command, rest } = parseCompose(argv);
  if (command === 'config' && rest.includes('--services')) {
    logEntry({ command });
    const services = process.env.FAKE_SERVICES ?? 'app\nrealtime\nworker\ngarage';
    process.stdout.write(services.endsWith('\n') ? services : services + '\n');
    process.exit(0);
  }
  if (command === 'pull') {
    logEntry({ command });
    if (process.env.FAKE_FAIL_PULL === '1') fail('pull failed');
    process.exit(0);
  }
  if (command === 'run') {
    logEntry({ command });
    const joined = rest.join(' ');
    if (joined.includes('ai-deployment-preflight.ts')) {
      if (process.env.FAKE_FAIL_PREFLIGHT === '1') fail('preflight rejected');
      process.exit(0);
    }
    if (joined.includes('migrate.ts')) {
      if (process.env.FAKE_FAIL_MIGRATE === '1') fail('migration failed');
      process.exit(0);
    }
    process.exit(0);
  }
  if (command === 'stop') {
    logEntry({ command });
    if (process.env.FAKE_FAIL_STOP === '1') fail('stop failed');
    process.exit(0);
  }
  if (command === 'up') {
    logEntry({ command });
    if (process.env.FAKE_FAIL_UP === '1') fail('up failed');
    process.exit(0);
  }
  if (command === 'ps') {
    logEntry({ command });
    if (!rest.includes('-q')) {
      process.stdout.write('NAME STATUS\n');
      process.exit(0);
    }
    const services = rest.filter(
      (arg, index) =>
        !arg.startsWith('-') &&
        rest[index - 1] !== '--status' &&
        arg !== 'running',
    );
    if (services.length > 1) {
      if (process.env.FAKE_NO_RUNNING_WRITERS === '1') process.exit(0);
      process.stdout.write('old-writer-1\n');
      process.exit(0);
    }
    const service = services[0];
    if (service === 'worker') {
      if (process.env.FAKE_FAIL_WORKER_RUNNING === '1') process.exit(0);
      process.stdout.write('worker-123\n');
      process.exit(0);
    }
    process.stdout.write(service + '-123\n');
    process.exit(0);
  }
  if (command === 'logs') {
    logEntry({ command });
    process.exit(0);
  }
  if (command === 'exec') {
    const { flags, service, command: execCommand } = parseExec(rest);
    const joined = execCommand.join(' ');
    logEntry({ command, service, execCommand, flags });
    if (service === 'db') {
      if (joined.includes('pg_dump')) {
        if (process.env.FAKE_FAIL_PG_DUMP === '1') fail('pg_dump failed');
        process.stdout.write(Buffer.from('PGDMP_fake_dump_payload'));
        process.exit(0);
      }
      if (execCommand[0] === 'sh') {
        if (process.env.FAKE_FAIL_DB_PROBE === '1') fail('db probe failed');
        process.stdout.write('1\n');
        process.exit(0);
      }
      if (joined.includes('pg_restore --list')) {
        await stdinBytes();
        if (process.env.FAKE_FAIL_PG_RESTORE_LIST === '1') fail('pg_restore list failed');
        process.exit(0);
      }
      if (execCommand[0] === 'pg_restore') {
        await stdinBytes();
        if (process.env.FAKE_FAIL_PG_RESTORE === '1') fail('pg_restore failed');
        process.exit(0);
      }
      if (execCommand[0] === 'psql') {
        const databaseIndex = execCommand.indexOf('-d');
        const database = databaseIndex >= 0 ? execCommand[databaseIndex + 1] : 'postgres';
        const sql = execCommand[execCommand.length - 1];
        const result = psqlResult(sql, database);
        if (result !== '') process.stdout.write(result + '\n');
        process.exit(0);
      }
      fail('unexpected db command: ' + joined);
    }
    if (service === 'garage') {
      if (process.env.FAKE_FAIL_GARAGE === '1') fail('garage unhealthy');
      process.exit(0);
    }
    if (service === 'app' || service === 'realtime') {
      if (joined.includes('backup-object.ts')) {
        if (joined.includes(' put ')) {
          const keyIndex = execCommand.indexOf('--key');
          const key = keyIndex >= 0 ? execCommand[keyIndex + 1] : 'unknown-key';
          const bytes = await stdinBytes();
          const target = join(backupDir, key);
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, bytes);
          process.stdout.write(JSON.stringify({ key, bytes: bytes.byteLength, sha256: sha256(bytes) }) + '\n');
          process.exit(0);
        }
        if (joined.includes(' prune ')) {
          process.stdout.write(JSON.stringify({ deletedCount: 0, deletedKeys: [] }) + '\n');
          process.exit(0);
        }
        if (joined.includes(' get ')) {
          let key = null;
          const keyIndex = execCommand.indexOf('--key');
          if (keyIndex >= 0) key = execCommand[keyIndex + 1];
          if (!key) {
            const envIndex = execCommand.indexOf('--env');
            const envName = envIndex >= 0 ? execCommand[envIndex + 1] : '';
            const listDir = join(backupDir, 'db-backups', envName);
            if (!existsSync(listDir)) fail('no backups');
            const keys = readdirSync(listDir).sort();
            if (keys.length === 0) fail('no backups');
            key = 'db-backups/' + envName + '/' + keys[keys.length - 1];
          }
          const source = join(backupDir, key);
          if (!existsSync(source)) fail('missing backup object ' + key);
          process.stdout.write(readFileSync(source));
          process.exit(0);
        }
      }
      if (joined.includes('backup-garage-assets.ts')) {
        if (process.env.FAKE_FAIL_ASSET_BACKUP === '1') fail('asset backup failed');
        const action = execCommand[2] ?? 'unknown';
        const envIndex = execCommand.indexOf('--env');
        const environment = envIndex >= 0 ? execCommand[envIndex + 1] : '';
        process.stdout.write(JSON.stringify({ status: 'ok', action, environment }) + '\n');
        process.exit(0);
      }
      if (joined.includes('bun -e')) {
        if (service === 'realtime' && process.env.FAKE_FAIL_REALTIME === '1') fail('realtime failed');
        if (service === 'app' && process.env.FAKE_FAIL_HEALTH === '1') fail('health failed');
        process.stdout.write('ok\n');
        process.exit(0);
      }
      fail('unexpected app command: ' + joined);
    }
    fail('unexpected exec service: ' + service);
  }
  fail('unexpected compose command: ' + command);
}

if (argv[0] === 'inspect') {
  logEntry({ command: 'inspect' });
  const formatIndex = argv.indexOf('--format');
  const format = formatIndex >= 0 ? argv[formatIndex + 1] : '';
  if (format.includes('com.docker.compose.project')) {
    process.stdout.write(composeName() + '\n');
  } else if (format.includes('com.docker.compose.service')) {
    process.stdout.write('db\n');
  } else if (format.includes('.State.Health')) {
    process.stdout.write((process.env.FAKE_WORKER_HEALTH ?? 'healthy') + '\n');
  } else {
    process.stdout.write('healthy\n');
  }
  process.exit(0);
}
if (argv[0] === 'image' && argv[1] === 'prune') {
  logEntry({ command: 'image-prune' });
  process.exit(0);
}
fail('unexpected docker invocation: ' + argv.join(' '));
`;

const FAKE_OPENSSL_SOURCE = String.raw`
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
let input = '';
let output = '';
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === '-in') input = args[index + 1];
  if (args[index] === '-out') output = args[index + 1];
}
const bytes = input
  ? new Uint8Array(readFileSync(input))
  : new Uint8Array(await Bun.stdin.arrayBuffer());
if (output) writeFileSync(output, bytes);
else process.stdout.write(bytes);
`;

interface Harness {
  root: string;
  bin: string;
  logPath: string;
  backupDir: string;
  env: Record<string, string>;
  cleanup(): void;
}

function createHarness(extraEnv: Record<string, string> = {}): Harness {
  const root = mkdtempSync(join(tmpdir(), 'iserve-deploy-test-'));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const logPath = join(root, 'docker.log');
  const backupDir = join(root, 'backups');
  mkdirSync(backupDir, { recursive: true });
  const dockerSource = join(root, 'fake-docker.ts');
  const opensslSource = join(root, 'fake-openssl.ts');
  writeFileSync(dockerSource, FAKE_DOCKER_SOURCE);
  writeFileSync(opensslSource, FAKE_OPENSSL_SOURCE);
  writeExecutable(join(bin, 'docker'), wrapperScript(dockerSource));
  writeExecutable(join(bin, 'openssl'), wrapperScript(opensslSource));
  writeExecutable(join(bin, 'sleep'), '#!/usr/bin/env bash\nexit 0\n');
  return {
    root,
    bin,
    logPath,
    backupDir,
    env: {
      FAKE_DOCKER_LOG: logPath,
      FAKE_BACKUP_DIR: backupDir,
      ...extraEnv,
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

function run(
  harness: Harness,
  script: string,
  args: string[],
  cwd: string,
  extraEnv: Record<string, string> = {},
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync('bash', [script, ...args], {
    cwd,
    env: {
      ...process.env,
      PATH: `${harness.bin}:${process.env.PATH ?? ''}`,
      ...harness.env,
      ...extraEnv,
    },
    encoding: 'utf8',
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function envText(values: Record<string, string>): string {
  return (
    Object.entries(values)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n') + '\n'
  );
}

function writePrivateFile(path: string, content: string, mode = 0o600): void {
  writeFileSync(path, content, { mode });
  chmodSync(path, mode);
}

function makeDeployDir(
  harness: Harness,
  directoryName: 'staging' | 'production',
  options: {
    composeName?: string;
    env?: Record<string, string>;
    mode?: number;
    writeEnv?: boolean;
  } = {},
): string {
  const dir = join(harness.root, directoryName);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'compose.yaml'),
    `name: ${options.composeName ?? `iserve-${directoryName}`}\nservices:\n  app: {}\n`,
  );
  if (options.writeEnv !== false) {
    writePrivateFile(
      join(dir, '.env'),
      envText({
        APP_IMAGE: PREV_IMAGE,
        POSTGRES_USER: directoryName === 'staging' ? 'iserve_staging' : 'iserve_prod',
        POSTGRES_PASSWORD: 'ci-db-password',
        POSTGRES_DB: directoryName === 'staging' ? 'iserve_staging' : 'iserve_prod',
        DATABASE_URL:
          directoryName === 'staging'
            ? 'postgres://iserve_staging:ci-db-password@db:5432/iserve_staging'
            : 'postgres://iserve_prod:ci-db-password@db:5432/iserve_prod',
        ...options.env,
      }),
      options.mode ?? 0o600,
    );
  }
  return dir;
}

function backupEnv(dir: 'staging' | 'production'): Record<string, string> {
  const isStaging = dir === 'staging';
  return {
    ASSET_STORAGE_DRIVER: 's3',
    S3_ENDPOINT: 'http://garage:3900',
    S3_REGION: 'garage',
    S3_BUCKET: isStaging ? 'iserve-staging-assets' : 'iserve-prod-assets',
    S3_ACCESS_KEY_ID: 'asset-access-key',
    S3_SECRET_ACCESS_KEY: 'asset-secret-key',
    S3_FORCE_PATH_STYLE: 'true',
    BACKUP_S3_ENDPOINT: 'https://backup.example.test',
    BACKUP_S3_REGION: 'auto',
    BACKUP_S3_BUCKET: isStaging ? 'iserve-staging-backups' : 'iserve-production-backups',
    BACKUP_S3_ACCESS_KEY_ID: 'backup-access-key',
    BACKUP_S3_SECRET_ACCESS_KEY: 'backup-secret-key-value',
    BACKUP_S3_FORCE_PATH_STYLE: 'false',
    BACKUP_PASSPHRASE: 'test-backup-passphrase-12345',
    BACKUP_RETENTION_DAYS: '7',
  };
}

function readLogEntries(harness: Harness): Array<Record<string, unknown>> {
  if (!existsSync(harness.logPath)) return [];
  return readFileSync(harness.logPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

function logArgText(entry: Record<string, unknown>): string {
  return ((entry.argv as string[]) ?? []).join(' ');
}

describe('deploy.sh rollout safety', () => {
  test('stages the candidate image, migrates after stopping writers, and persists atomically after success', () => {
    const harness = createHarness({ FAKE_SERVICES: 'app\nrealtime\nworker\ngarage' });
    try {
      const dir = makeDeployDir(harness, 'staging');
      const staleTemp = join(dir, '.env.tmp.stale');
      writePrivateFile(staleTemp, 'stale');
      const result = run(harness, DEPLOY_SCRIPT, [dir, NEW_IMAGE], dir, {
        FAKE_SERVICES: 'app\nrealtime\nworker\ngarage',
      });
      expect(result.status).toBe(0);
      const env = readFileSync(join(dir, '.env'), 'utf8');
      expect(env).toContain(`APP_IMAGE=${NEW_IMAGE}`);
      expect(env).not.toContain(PREV_IMAGE);
      expect(statSync(join(dir, '.env')).mode & 0o777).toBe(0o600);
      expect(existsSync(staleTemp)).toBe(false);
      const tempFiles = readdirSync(dir).filter((name) =>
        name.startsWith('.env.tmp.'),
      );
      expect(tempFiles).toEqual([]);

      const entries = readLogEntries(harness);
      const commands = entries.map((entry) => entry.argv as string[]);
      const stopIndex = commands.findIndex((argv) => argv.includes('stop'));
      const migrateIndex = commands.findIndex((argv) =>
        argv.some((arg) => arg.includes('migrate.ts')),
      );
      const upIndex = commands.findIndex(
        (argv) =>
          argv.includes('up') &&
          argv.includes('app') &&
          argv.includes('worker'),
      );
      expect(stopIndex).toBeGreaterThan(-1);
      expect(migrateIndex).toBeGreaterThan(stopIndex);
      expect(upIndex).toBeGreaterThan(migrateIndex);
      const migratedRun = entries[migrateIndex];
      expect(migratedRun.appImage).toBe(NEW_IMAGE);
      expect(
        entries.some(
          (entry) =>
            (entry.argv as string[]).join(' ').includes('health/ready') ||
            logArgText(entry).includes('fetch('),
        ),
      ).toBe(true);
    } finally {
      harness.cleanup();
    }
  });

  test('leaves .env and running stack untouched on pull failure', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging');
      const result = run(harness, DEPLOY_SCRIPT, [dir, NEW_IMAGE], dir, {
        FAKE_FAIL_PULL: '1',
        FAKE_SERVICES: 'app\nrealtime\nworker\ngarage',
      });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('Failed to pull');
      const env = readFileSync(join(dir, '.env'), 'utf8');
      expect(env).toContain(`APP_IMAGE=${PREV_IMAGE}`);
      const entries = readLogEntries(harness);
      expect(entries.some((entry) => (entry.argv as string[]).includes('stop'))).toBe(false);
      expect(
        entries.some((entry) =>
          (entry.argv as string[]).some((arg) => arg.includes('migrate.ts')),
        ),
      ).toBe(false);
      expect(readdirSync(dir).filter((name) => name.startsWith('.env.tmp.'))).toEqual([]);
    } finally {
      harness.cleanup();
    }
  });

  test('rejects invalid target image and missing env before touching services', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging');
      const invalid = run(harness, DEPLOY_SCRIPT, [dir, 'bad image value'], dir);
      expect(invalid.status).not.toBe(0);
      expect(invalid.stderr).toContain('invalid target image');
      expect(readLogEntries(harness)).toEqual([]);

      const harness2 = createHarness();
      try {
        const missingDir = makeDeployDir(harness2, 'staging', {
          writeEnv: false,
        });
        const missing = run(harness2, DEPLOY_SCRIPT, [missingDir, NEW_IMAGE], missingDir);
        expect(missing.status).not.toBe(0);
        expect(missing.stderr).toContain('.env not found');
        expect(readLogEntries(harness2)).toEqual([]);
      } finally {
        harness2.cleanup();
      }
    } finally {
      harness.cleanup();
    }
  });

  test('stops before migrations when preflight rejects and never mutates .env', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'production');
      const result = run(harness, DEPLOY_SCRIPT, [dir, NEW_IMAGE], dir, {
        FAKE_FAIL_PREFLIGHT: '1',
        FAKE_SERVICES: 'app\nrealtime\nworker',
      });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('preflight rejected');
      expect(readFileSync(join(dir, '.env'), 'utf8')).toContain(
        `APP_IMAGE=${PREV_IMAGE}`,
      );
      const entries = readLogEntries(harness);
      expect(entries.some((entry) => (entry.argv as string[]).includes('stop'))).toBe(false);
      const preflight = entries.find((entry) =>
        (entry.argv as string[]).some((arg) => arg.includes('ai-deployment-preflight.ts')),
      );
      expect(preflight).toBeDefined();
      expect(preflightArgText(preflight!)).toContain('--production');
      expect(preflightArgText(preflight!)).toContain('--require-profile client');
    } finally {
      harness.cleanup();
    }
  });

  test('requires client profile for staging deployment preflight', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging');
      const result = run(harness, DEPLOY_SCRIPT, [dir, NEW_IMAGE], dir, {
        FAKE_FAIL_PREFLIGHT: '1',
        FAKE_SERVICES: 'app\nrealtime\nworker\ngarage',
      });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('preflight rejected');
      const entries = readLogEntries(harness);
      const preflight = entries.find((entry) =>
        (entry.argv as string[]).some((arg) =>
          arg.includes('ai-deployment-preflight.ts'),
        ),
      );
      expect(preflight).toBeDefined();
      expect(preflightArgText(preflight!)).toContain('--require-profile client');
    } finally {
      harness.cleanup();
    }
  });

  test('restores previous stack and preserves .env on migration failure', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging');
      const result = run(harness, DEPLOY_SCRIPT, [dir, NEW_IMAGE], dir, {
        FAKE_FAIL_MIGRATE: '1',
        FAKE_SERVICES: 'app\nrealtime\nworker\ngarage',
      });
      expect(result.status).not.toBe(0);
      expect(readFileSync(join(dir, '.env'), 'utf8')).toContain(
        `APP_IMAGE=${PREV_IMAGE}`,
      );
      expect(result.stderr).toContain('Application rollback');
      expect(result.stderr).toContain('Database rollback is NOT performed');
      const entries = readLogEntries(harness);
      const rollbackUp = entries.find(
        (entry) =>
          (entry.argv as string[]).includes('up') &&
          entry.appImage === PREV_IMAGE &&
          (entry.argv as string[]).includes('worker'),
      );
      expect(rollbackUp).toBeDefined();
    } finally {
      harness.cleanup();
    }
  });

  test('restores previous stack on failed application health JSON check', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging');
      const result = run(harness, DEPLOY_SCRIPT, [dir, NEW_IMAGE], dir, {
        FAKE_FAIL_HEALTH: '1',
        FAKE_SERVICES: 'app\nrealtime\nworker\ngarage',
      });
      expect(result.status).not.toBe(0);
      expect(readFileSync(join(dir, '.env'), 'utf8')).toContain(
        `APP_IMAGE=${PREV_IMAGE}`,
      );
      expect(result.stderr).toContain('Application rollback');
      const entries = readLogEntries(harness);
      expect(
        entries.some(
          (entry) =>
            (entry.argv as string[]).includes('up') &&
            entry.appImage === PREV_IMAGE,
        ),
      ).toBe(true);
    } finally {
      harness.cleanup();
    }
  });

  test('restores previous stack when worker health is unhealthy', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging');
      const result = run(harness, DEPLOY_SCRIPT, [dir, NEW_IMAGE], dir, {
        FAKE_WORKER_HEALTH: 'unhealthy',
        FAKE_SERVICES: 'app\nrealtime\nworker\ngarage',
      });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('worker health status is unhealthy');
      expect(result.stderr).toContain('Application rollback');
      expect(readFileSync(join(dir, '.env'), 'utf8')).toContain(
        `APP_IMAGE=${PREV_IMAGE}`,
      );
    } finally {
      harness.cleanup();
    }
  });

  test('run production compose without garage service and still verify JSON readiness', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'production');
      const result = run(harness, DEPLOY_SCRIPT, [dir, NEW_IMAGE], dir, {
        FAKE_SERVICES: 'app\nrealtime\nworker',
      });
      expect(result.status).toBe(0);
      const entries = readLogEntries(harness);
      expect(
        entries.some(
          (entry) =>
            (entry.argv as string[]).includes('exec') &&
            (entry.argv as string[]).includes('garage'),
        ),
      ).toBe(false);
      expect(readFileSync(join(dir, '.env'), 'utf8')).toContain(
        `APP_IMAGE=${NEW_IMAGE}`,
      );
    } finally {
      harness.cleanup();
    }
  });
});

function preflightArgText(entry: Record<string, unknown>): string {
  return logArgText(entry);
}

describe('backup-db.sh safety', () => {
  test('uploads an encrypted dump to the dedicated staging target and prints only checksum summary', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging', {
        env: backupEnv('staging'),
      });
      const result = run(harness, BACKUP_DB_SCRIPT, ['--env', 'staging'], dir);
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('BACKUP_ENV=staging');
      expect(result.stdout).toContain('BACKUP_DB=iserve_staging');
      expect(result.stdout).not.toContain('test-backup-passphrase-12345');
      expect(result.stdout).not.toContain('backup-secret-key-value');
      expect(result.stdout).not.toContain('asset-secret-key');
      const keyLine = result.stdout
        .split('\n')
        .find((line) => line.startsWith('BACKUP_OBJECT_KEY='));
      const shaLine = result.stdout
        .split('\n')
        .find((line) => line.startsWith('BACKUP_SHA256='));
      const bytesLine = result.stdout
        .split('\n')
        .find((line) => line.startsWith('BACKUP_BYTES='));
      expect(keyLine).toBeDefined();
      expect(shaLine).toBeDefined();
      expect(bytesLine).toBeDefined();
      const key = keyLine!.split('=')[1];
      expect(key).toMatch(/^db-backups\/staging\/\d{8}T\d{6}Z\.dump\.enc$/);
      const storedFile = join(harness.backupDir, key);
      expect(existsSync(storedFile)).toBe(true);
      const stored = readFileSync(storedFile);
      expect(stored.toString()).toBe('PGDMP_fake_dump_payload');
      const expectedSha = new Bun.CryptoHasher('sha256').update(stored).digest('hex');
      expect(shaLine).toBe(`BACKUP_SHA256=${expectedSha}`);
      expect(bytesLine).toBe(`BACKUP_BYTES=${stored.byteLength}`);
      const entries = readLogEntries(harness);
      const allArgs = entries.flatMap((entry) => entry.argv as string[]).join(' ');
      expect(allArgs).toContain('prune');
      expect(allArgs).not.toContain('backup-secret-key-value');
      expect(allArgs).not.toContain('test-backup-passphrase-12345');
      expect(allArgs).not.toContain('asset-secret-key');
    } finally {
      harness.cleanup();
    }
  });

  test('fails closed on missing staging backup S3 configuration', () => {
    const harness = createHarness();
    try {
      const env = backupEnv('staging');
      const dir = makeDeployDir(harness, 'staging', {
        env: {
          ...env,
          BACKUP_S3_ENDPOINT: '',
          BACKUP_S3_BUCKET: '',
          BACKUP_S3_ACCESS_KEY_ID: '',
          BACKUP_S3_SECRET_ACCESS_KEY: '',
        },
      });
      const result = run(harness, BACKUP_DB_SCRIPT, ['--env', 'staging'], dir);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toMatch(/BACKUP_S3_.*required/);
      expect(readLogEntries(harness)).toEqual([]);
    } finally {
      harness.cleanup();
    }
  });

  test('rejects asset endpoint or bucket reuse for staging backup', () => {
    const harness = createHarness();
    try {
      const env = backupEnv('staging');
      const sameBucket = makeDeployDir(harness, 'staging', {
        env: { ...env, BACKUP_S3_BUCKET: env.S3_BUCKET },
      });
      const bucketResult = run(
        harness,
        BACKUP_DB_SCRIPT,
        ['--env', 'staging'],
        sameBucket,
      );
      expect(bucketResult.status).not.toBe(0);
      expect(bucketResult.stderr).toContain('must differ from asset');

      const sameEndpoint = run(
        harness,
        BACKUP_DB_SCRIPT,
        ['--env', 'staging'],
        makeDeployDir(harness, 'staging', {
          env: { ...env, BACKUP_S3_ENDPOINT: env.S3_ENDPOINT },
        }),
      );
      expect(sameEndpoint.status).not.toBe(0);
      expect(sameEndpoint.stderr).toContain('must differ from asset');
    } finally {
      harness.cleanup();
    }
  });

  test('rejects wrong environment, wrong database target, and loose env permissions', () => {
    const harness = createHarness();
    try {
      const env = backupEnv('staging');
      const wrongDb = makeDeployDir(harness, 'staging', {
        env: {
          ...env,
          POSTGRES_DB: 'iserve_prod',
          DATABASE_URL: 'postgres://x:y@db:5432/iserve_prod',
        },
      });
      const wrongDbResult = run(
        harness,
        BACKUP_DB_SCRIPT,
        ['--env', 'staging'],
        wrongDb,
      );
      expect(wrongDbResult.status).not.toBe(0);
      expect(wrongDbResult.stderr).toContain('POSTGRES_DB');

      const wrongDir = makeDeployDir(harness, 'staging', { env });
      const wrongDirResult = run(
        harness,
        BACKUP_DB_SCRIPT,
        ['--env', 'production'],
        wrongDir,
      );
      expect(wrongDirResult.status).not.toBe(0);
      expect(wrongDirResult.stderr).toContain('does not match deploy directory');

      const looseEnv = makeDeployDir(harness, 'production', {
        env: backupEnv('production'),
        mode: 0o644,
      });
      const looseResult = run(
        harness,
        BACKUP_DB_SCRIPT,
        ['--env', 'production'],
        looseEnv,
      );
      expect(looseResult.status).not.toBe(0);
      expect(looseResult.stderr).toContain('mode 600 or 400');
    } finally {
      harness.cleanup();
    }
  });
});

describe('restore-drill.sh safety', () => {
  function seedBackup(
    harness: Harness,
    envName: 'staging' | 'production',
    key: string,
  ): void {
    const target = join(harness.backupDir, key);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, Buffer.from('PGDMP_fake_dump_payload'));
  }

  test('restores into a unique disposable database, verifies counts, and drops only its own target', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging', {
        env: backupEnv('staging'),
      });
      const key = 'db-backups/staging/20261225T102030Z.dump.enc';
      seedBackup(harness, 'staging', key);
      const result = run(
        harness,
        RESTORE_DRILL_SCRIPT,
        ['--env', 'staging', '--key', key],
        dir,
      );
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('RESTORE_DRILL_COUNTS migrations=5 users=7 learning_units=3');
      expect(result.stdout).toContain('RESTORE_DRILL_PASS');
      expect(result.stderr).toBe('');
      const entries = readLogEntries(harness);
      const sqlCalls = entries
        .filter((entry) => entry.service === 'db')
        .map((entry) => (entry.execCommand as string[]) ?? [])
        .filter((command) => command[0] === 'psql')
        .map((command) => command[command.length - 1]);
      const createSql = sqlCalls.find((sql) => sql.startsWith('CREATE DATABASE '));
      const dropSql = sqlCalls.find((sql) => sql.startsWith(DROP_DB + ' '));
      expect(createSql).toBeDefined();
      expect(dropSql).toBeDefined();
      const createdDb = createSql!.replace('CREATE DATABASE ', '');
      expect(createdDb).toMatch(
        /^iserve_drill_staging_\d{14}_\d+_\d+$/,
      );
      expect(createdDb).not.toBe('iserve_restore_drill');
      expect(createdDb).not.toBe('iserve_staging');
      expect(dropSql).toBe(`${DROP_DB} IF EXISTS ${createdDb}`);
      expect(sqlCalls.some((sql) => sql.includes('iserve_restore_drill'))).toBe(false);
      expect(
        entries.some(
          (entry) =>
            entry.service === 'db' &&
            ((entry.execCommand as string[]) ?? [])[0] === 'pg_restore',
        ),
      ).toBe(true);
    } finally {
      harness.cleanup();
    }
  });

  test('rejects mismatched env/directory, cross-environment key, and wrong compose target', () => {
    const harness = createHarness();
    try {
      const env = backupEnv('staging');
      const dir = makeDeployDir(harness, 'staging', { env });
      seedBackup(
        harness,
        'staging',
        'db-backups/staging/20261225T102030Z.dump.enc',
      );
      const crossKey = run(
        harness,
        RESTORE_DRILL_SCRIPT,
        ['--env', 'staging', '--key', 'db-backups/production/20261225T102030Z.dump.enc'],
        dir,
      );
      expect(crossKey.status).not.toBe(0);
      expect(crossKey.stderr).toContain('--key must be an object key under db-backups/staging/');
      expect(readLogEntries(harness)).toEqual([]);

      const wrongDir = run(harness, RESTORE_DRILL_SCRIPT, ['--env', 'production'], dir);
      expect(wrongDir.status).not.toBe(0);
      expect(wrongDir.stderr).toContain('does not match deploy directory');
      expect(readLogEntries(harness)).toEqual([]);

      const wrongCompose = join(harness.root, 'staging-wrong-compose');
      mkdirSync(wrongCompose, { recursive: true });
      writeFileSync(
        join(wrongCompose, 'compose.yaml'),
        'name: iserve-production\nservices: {}\n',
      );
      writePrivateFile(
        join(wrongCompose, '.env'),
        envText({ ...env }),
      );
      const composeResult = run(
        harness,
        RESTORE_DRILL_SCRIPT,
        [
          '--env',
          'staging',
          '--key',
          'db-backups/staging/20261225T102030Z.dump.enc',
        ],
        wrongCompose,
      );
      expect(composeResult.status).not.toBe(0);
      expect(composeResult.stderr).toContain('project name');
      expect(readLogEntries(harness)).toEqual([]);
    } finally {
      harness.cleanup();
    }
  });

  test('fails before creating a database when the chosen disposable name already exists', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging', {
        env: backupEnv('staging'),
      });
      seedBackup(
        harness,
        'staging',
        'db-backups/staging/20261225T102030Z.dump.enc',
      );
      const result = run(
        harness,
        RESTORE_DRILL_SCRIPT,
        ['--env', 'staging', '--key', 'db-backups/staging/20261225T102030Z.dump.enc'],
        dir,
        { FAKE_DB_EXISTS: '1' },
      );
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('already exists');
      const entries = readLogEntries(harness);
      expect(
        entries.some(
          (entry) =>
            ((entry.execCommand as string[]) ?? [])[0] === 'psql' &&
            ((entry.execCommand as string[]) ?? [])
              .join(' ')
              .includes('CREATE DATABASE'),
        ),
      ).toBe(false);
      expect(
        entries.some(
          (entry) =>
            ((entry.execCommand as string[]) ?? [])[0] === 'psql' &&
            ((entry.execCommand as string[]) ?? [])
              .join(' ')
              .includes(DROP_DB),
        ),
      ).toBe(false);
    } finally {
      harness.cleanup();
    }
  });

  test('drops only its own disposable database after a failed restore or failed count check', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging', {
        env: backupEnv('staging'),
      });
      seedBackup(
        harness,
        'staging',
        'db-backups/staging/20261225T102030Z.dump.enc',
      );
      const result = run(
        harness,
        RESTORE_DRILL_SCRIPT,
        ['--env', 'staging', '--key', 'db-backups/staging/20261225T102030Z.dump.enc'],
        dir,
        { FAKE_MIGRATIONS: '0' },
      );
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('no Drizzle migration history');
      const entries = readLogEntries(harness);
      const sqlCalls = entries
        .filter((entry) => ((entry.execCommand as string[]) ?? [])[0] === 'psql')
        .map((entry) => (entry.execCommand as string[])[
          (entry.execCommand as string[]).length - 1
        ]);
      const created = sqlCalls
        .find((sql) => sql.startsWith('CREATE DATABASE '))!
        .replace('CREATE DATABASE ', '');
      const drops = sqlCalls.filter((sql) => sql.startsWith(DROP_DB + ' '));
      expect(drops).toEqual([`${DROP_DB} IF EXISTS ${created}`]);
    } finally {
      harness.cleanup();
    }
  });

  test('cleans up its disposable database when pg_restore fails', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging', {
        env: backupEnv('staging'),
      });
      seedBackup(
        harness,
        'staging',
        'db-backups/staging/20261225T102030Z.dump.enc',
      );
      const result = run(
        harness,
        RESTORE_DRILL_SCRIPT,
        ['--env', 'staging', '--key', 'db-backups/staging/20261225T102030Z.dump.enc'],
        dir,
        { FAKE_FAIL_PG_RESTORE: '1' },
      );
      expect(result.status).not.toBe(0);
      const entries = readLogEntries(harness);
      const sqlCalls = entries
        .filter((entry) => ((entry.execCommand as string[]) ?? [])[0] === 'psql')
        .map(
          (entry) =>
            (entry.execCommand as string[])[(entry.execCommand as string[]).length - 1],
        );
      const created = sqlCalls
        .find((sql) => sql.startsWith('CREATE DATABASE '))!
        .replace('CREATE DATABASE ', '');
      expect(sqlCalls).toContain(`${DROP_DB} IF EXISTS ${created}`);
    } finally {
      harness.cleanup();
    }
  });
});

describe('backup-assets.sh wrapper safety', () => {
  test('passes the call to the packaged backup script and keeps secrets out of argv', () => {
    const harness = createHarness();
    try {
      const dir = makeDeployDir(harness, 'staging', {
        env: backupEnv('staging'),
      });
      const result = run(
        harness,
        join(REPO_ROOT, 'deploy/scripts/backup-assets.sh'),
        ['--action', 'backup'],
        dir,
      );
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('"status":"ok"');
      expect(result.stdout).toContain('"action":"backup"');
      const entries = readLogEntries(harness);
      const invocation = entries.find((entry) =>
        ((entry.execCommand as string[]) ?? [])
          .join(' ')
          .includes('scripts/storage/backup-garage-assets.ts'),
      );
      expect(invocation).toBeDefined();
      expect((invocation!.execCommand as string[]).join(' ')).toContain(
        'backup --env staging',
      );
      const allArgs = entries.flatMap((entry) => entry.argv as string[]).join(' ');
      expect(allArgs).not.toContain('backup-secret-key-value');
      expect(allArgs).not.toContain('asset-secret-key');
      expect(result.stdout).not.toContain('backup-secret-key-value');
      expect(result.stderr).toBe('');
    } finally {
      harness.cleanup();
    }
  });

  test('rejects missing backup config and asset bucket reuse before running the container', () => {
    const harness = createHarness();
    try {
      const env = backupEnv('staging');
      const missingDir = makeDeployDir(harness, 'staging', {
        env: { ...env, BACKUP_S3_BUCKET: '', BACKUP_S3_ENDPOINT: '' },
      });
      const missing = run(
        harness,
        join(REPO_ROOT, 'deploy/scripts/backup-assets.sh'),
        ['--action', 'verify'],
        missingDir,
      );
      expect(missing.status).not.toBe(0);
      expect(missing.stderr).toMatch(/BACKUP_S3_(ENDPOINT|BUCKET) is required/);
      expect(readLogEntries(harness)).toEqual([]);

      const reusedDir = makeDeployDir(harness, 'staging', {
        env: { ...env, BACKUP_S3_BUCKET: env.S3_BUCKET },
      });
      const reused = run(
        harness,
        join(REPO_ROOT, 'deploy/scripts/backup-assets.sh'),
        ['--action', 'backup'],
        reusedDir,
      );
      expect(reused.status).not.toBe(0);
      expect(reused.stderr).toContain('must differ from the asset bucket');
      expect(readLogEntries(harness)).toEqual([]);
    } finally {
      harness.cleanup();
    }
  });
});

describe('workflow, template, and runtime health static safeguards', () => {
  test('deployment workflow is target-serialized, ref-restricted, quality-gated, and pins known action SHAs', () => {
    const workflow = readFileSync(
      join(REPO_ROOT, '.github/workflows/deploy.yml'),
      'utf8',
    );
    expect(workflow).toContain("branches: ['staging', 'main']");
    expect(workflow).not.toContain("'dev'");
    expect(workflow).toContain('validate-target');
    expect(workflow).toContain('staging) EXPECTED_REF="staging"');
    expect(workflow).toContain('production) EXPECTED_REF="main"');
    expect(workflow).toContain(
      'group: deploy-${{ github.event_name == \'workflow_dispatch\' && github.event.inputs.environment || (github.ref_name == \'main\' && \'production\' || \'staging\') }}',
    );
    expect(workflow).not.toContain('group: deploy-${{ github.ref }}');
    expect(workflow).toContain('needs: [validate-target]');
    expect(workflow).toContain('needs: [validate-target, quality]');
    expect(workflow).not.toContain(
      "github.event_name == 'push' && github.ref_name == 'main') ||",
    );
    expect(workflow).toContain(
      'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
    );
    expect(workflow).toContain(
      'docker/setup-buildx-action@8d2750c68a42422c14e847fe6c8ac0403b4cbd6f # v3.12.0',
    );
    expect(workflow).toContain(
      'docker/build-push-action@263435318d21b8e681c14492fe198d362a7d2c83 # v6.18.0',
    );
    expect(workflow).not.toContain('actions/checkout@v7.0.1');
    expect(workflow).not.toContain('docker/setup-buildx-action@v3');
    expect(workflow).not.toContain('docker/build-push-action@v6');
    const stagingEnv = workflow.slice(
      workflow.indexOf('deploy-staging:'),
      workflow.indexOf('deploy-production:'),
    );
    const productionEnv = workflow.slice(workflow.indexOf('deploy-production:'));
    for (const scriptName of ['backup-db.sh', 'restore-drill.sh', 'backup-assets.sh']) {
      expect(stagingEnv).toContain(`deploy/scripts/${scriptName}`);
      expect(productionEnv).toContain(`deploy/scripts/${scriptName}`);
    }
  });

  test('staging template uses the client real-AI profile while production stays compatible', () => {
    const staging = readFileSync(
      join(REPO_ROOT, 'deploy/staging/.env.example'),
      'utf8',
    );
    expect(staging).toContain('ISERVE_DEPLOYMENT_PROFILE=client');
    expect(staging).toContain('AI_PROVIDER_MODE=real');
    expect(staging).toContain('AI_LIVE_MODE=real');
    expect(staging).toContain('AI_EVALUATOR_MODE=real');
    expect(staging).toContain('AI_SPEECH_MODE=real');
    expect(staging).toContain('AI_TTS_MODE=real');
    expect(staging).toContain('AI_ALLOW_SYNTHETIC_IN_PRODUCTION=false');
    expect(staging).toContain('S3_ACCESS_MODE=proxy');
    expect(staging).toContain('ISERVE_AI_ACCESS_POLICY=internal_qa_only');
    expect(staging).toContain('ISERVE_INTERNAL_QA_PROFILE_SLUGS=');
    expect(staging).not.toContain('ISERVE_DEPLOYMENT_PROFILE=demo');
    expect(staging).not.toContain('AI_PROVIDER_MODE=mock');
    expect(staging).toContain('CHANGE_ME');
    const weakRehearsalPassword = ['pass', 'word', '123'].join('');
    expect(staging).not.toContain(weakRehearsalPassword);

    const production = readFileSync(
      join(REPO_ROOT, 'deploy/production/.env.example'),
      'utf8',
    );
    expect(production).toContain('ISERVE_DEPLOYMENT_PROFILE=client');
    expect(production).toContain('APP_IMAGE=');
    expect(production).not.toContain(weakRehearsalPassword);
  });

  test('compose files publish no internal ports and worker healthcheck uses the heartbeat file', () => {
    for (const file of ['deploy/staging/compose.yaml', 'deploy/production/compose.yaml']) {
      const compose = readFileSync(join(REPO_ROOT, file), 'utf8');
      expect(compose).not.toMatch(/^\s+ports:/m);
      expect(compose).toContain('/tmp/iserve-worker-heartbeat');
      expect(compose).toContain('mtimeMs <= 60000');
    }
    const production = readFileSync(
      join(REPO_ROOT, 'deploy/production/compose.yaml'),
      'utf8',
    );
    expect(production).not.toMatch(/^  garage:/m);
  });

  test('deploy script never runs destructive resets and checks JSON readiness status', () => {
    const script = readFileSync(DEPLOY_SCRIPT, 'utf8');
    expect(script).not.toContain('reset.ts');
    expect(script).not.toContain('db-reset');
    expect(script).not.toContain('seed.ts');
    expect(script).toContain('body?.status !== \'ok\'');
    expect(script).toContain('JSON.parse');
    expect(script).toContain('compose run --rm --no-deps app bun scripts/database/migrate.ts');
    expect(script).toContain('compose stop app realtime worker');
  });

  test('worker heartbeat is touched only after a successful probe and expires when stale', async () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-heartbeat-test-'));
    try {
      const path = join(root, 'worker-heartbeat');
      resetWorkerHeartbeat(path);
      expect(isWorkerHeartbeatFresh(path)).toBe(false);
      touchWorkerHeartbeat(path, new Date());
      expect(isWorkerHeartbeatFresh(path)).toBe(true);
      expect(isWorkerHeartbeatFresh(path, Date.now() + 120_000)).toBe(false);

      resetWorkerHeartbeat(path);
      let probes = 0;
      const failing = startWorkerHeartbeat({
        path,
        intervalMs: 1000,
        probe: async () => {
          probes += 1;
          throw new Error('database unavailable');
        },
      });
      await failing.ready;
      failing.stop();
      expect(probes).toBeGreaterThanOrEqual(1);
      expect(existsSync(path)).toBe(false);

      const passing = startWorkerHeartbeat({
        path,
        intervalMs: 1000,
        probe: async () => {},
      });
      await passing.ready;
      passing.stop();
      expect(existsSync(path)).toBe(true);
      expect(isWorkerHeartbeatFresh(path)).toBe(true);
      resetWorkerHeartbeat(path);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('default heartbeat path is the container-local path used by compose healthchecks', () => {
    expect(DEFAULT_WORKER_HEARTBEAT_FILE).toBe('/tmp/iserve-worker-heartbeat');
  });
});

const DB_RESET_SCRIPT = join(REPO_ROOT, 'deploy/scripts/db-reset-staging.sh');
const DB_RESET_REMOTE_SCRIPT = join(
  REPO_ROOT,
  'deploy/scripts/db-reset-staging-remote.sh',
);
const FAKE_RESET_DOCKER_SOURCE = String.raw`#!/usr/bin/env bash
printf 'docker %s\n' "$*" >> "$FAKE_DOCKER_LOG"
if [[ "$1" == "image" && "$2" == "inspect" ]]; then
  exit 0
fi
if [[ "$1" == "inspect" ]]; then
  template="$3"
  case "$template" in
    *com.docker.compose.project*) printf 'iserve-staging\n' ;;
    *com.docker.compose.service*) printf 'db\n' ;;
    *Mounts*)
      if [[ "$FAKE_BAD_MOUNT" == "1" ]]; then
        printf '\n'
      else
        printf 'ok\n'
      fi
      ;;
  esac
  exit 0
fi
if [[ "$1" == "compose" ]]; then
  args="$*"
  case "$args" in
    *"config --images"*)
      printf 'dxflrs/garage:v2.6.0\n'
      ;;
    *"ps -q --status running worker"*)
      if [[ "$FAKE_FAIL_WORKER_RUNNING" != "1" ]]; then
        printf 'worker-123\n'
      fi
      ;;
    *"ps -q worker"*)
      if [[ "$FAKE_MISSING_WORKER" != "1" ]]; then
        printf 'worker-123\n'
      fi
      ;;
    *"ps -q db"*)
      printf 'db-123\n'
      ;;
    *"staging-reset.ts --plan"*)
      printf '%s\n' \
        '{' \
        '  "fingerprint": "0123456789abcdef01234567",' \
        '  "display": "database=db:5432/iserve_staging; storage=s3 http://garage:3900 bucket=iserve-staging-assets",' \
        '  "executable": true' \
        '}'
      ;;
    *"staging-reset.ts --execute"*)
      if [[ "$FAKE_FAIL_RESET" == "1" ]]; then
        printf 'simulated reset failure\n' >&2
        exit 1
      fi
      ;;
  esac
  exit 0
fi
exit 0
`;
const FAKE_HOSTNAME_SOURCE = String.raw`#!/usr/bin/env bash
if [[ -n "$FAKE_HOSTNAME" ]]; then
  printf '%s\n' "$FAKE_HOSTNAME"
else
  printf 'iserve\n'
fi
`;
const FAKE_STAT_SOURCE = String.raw`#!/usr/bin/env bash
if [[ -n "$FAKE_ENV_MODE" ]]; then
  printf '%s\n' "$FAKE_ENV_MODE"
else
  printf '600\n'
fi
`;
const FAKE_COMMAND_RECORDER = String.raw`#!/usr/bin/env bash
printf '%s %s\n' "$0" "$*" >> "$FAKE_COMMAND_LOG"
exit 0
`;
const FAKE_BACKUP_SOURCE = String.raw`#!/usr/bin/env bash
printf 'backup %s\n' "$*" >> "$FAKE_BACKUP_LOG"
printf 'BACKUP_OBJECT_KEY=db-backups/staging/20261225T000000Z.dump.enc\n'
`;
const FAKE_DRILL_SOURCE = String.raw`#!/usr/bin/env bash
printf 'drill %s\n' "$*" >> "$FAKE_BACKUP_LOG"
printf 'RESTORE_DRILL_PASS\n'
`;
interface ResetHarness extends Harness {
  stagingDir: string;
  remoteScript: string;
  commandLog: string;
  backupLog: string;
}
function createResetHarness(): ResetHarness {
  const root = mkdtempSync(join(tmpdir(), 'iserve-reset-wrapper-test-'));
  const bin = join(root, 'bin');
  const stagingDir = join(root, 'staging');
  const logPath = join(root, 'docker.log');
  const backupLog = join(root, 'backup.log');
  const commandLog = join(root, 'commands.log');
  mkdirSync(bin);
  mkdirSync(stagingDir);
  mkdirSync(join(root, 'deploy/scripts'), { recursive: true });
  writeFileSync(join(stagingDir, 'compose.yaml'), 'name: iserve-staging\n');
  writeFileSync(join(stagingDir, '.env'), 'POSTGRES_PASSWORD=fake\n', {
    mode: 0o600,
  });
  chmodSync(join(stagingDir, '.env'), 0o600);
  const remoteText = readFileSync(DB_RESET_REMOTE_SCRIPT, 'utf8').replaceAll(
    '/opt/iserve/staging',
    stagingDir,
  );
  const remoteScript = join(root, 'db-reset-staging-remote.sh');
  writeFileSync(remoteScript, remoteText);
  writeFileSync(join(root, 'deploy/scripts/db-reset-staging-remote.sh'), remoteText);
  writeExecutable(join(bin, 'docker'), FAKE_RESET_DOCKER_SOURCE);
  writeExecutable(join(bin, 'hostname'), FAKE_HOSTNAME_SOURCE);
  writeExecutable(join(bin, 'stat'), FAKE_STAT_SOURCE);
  writeExecutable(join(bin, 'scp'), FAKE_COMMAND_RECORDER);
  writeExecutable(join(bin, 'ssh'), FAKE_COMMAND_RECORDER);
  return {
    root,
    bin,
    logPath,
    backupDir: root,
    stagingDir,
    remoteScript,
    commandLog,
    backupLog,
    env: {
      FAKE_DOCKER_LOG: logPath,
      FAKE_BACKUP_LOG: backupLog,
      FAKE_COMMAND_LOG: commandLog,
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}
function runResetHarness(
  harness: ResetHarness,
  script: string,
  extraEnv: Record<string, string> = {},
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync('bash', [script], {
    cwd: harness.root,
    env: {
      NODE_ENV: 'test',
      PATH: `${harness.bin}:/usr/bin:/bin:/usr/sbin:/sbin`,
      ...harness.env,
      ...extraEnv,
    },
    encoding: 'utf8',
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}
function logText(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}
function writeBackupFixtures(harness: ResetHarness): void {
  writeFileSync(join(harness.stagingDir, 'backup-db.sh'), FAKE_BACKUP_SOURCE);
  writeFileSync(
    join(harness.stagingDir, 'restore-drill.sh'),
    FAKE_DRILL_SOURCE,
  );
}

describe('staging reset wrappers', () => {
  test('disposable remote reset skips backup, propagates mode and clears evidence before restart', () => {
    const harness = createResetHarness();
    try {
      const result = runResetHarness(harness, harness.remoteScript, {
        STAGING_RESET_AUTHORIZED: '1',
        STAGING_RESET_RECOVERY_MODE: 'disposable',
        STORAGE_PURGE: '1',
        FORCE: '1',
      });
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        'Staging disposable reset: no database backup or restore point will be created.',
      );
      expect(result.stdout).not.toContain(
        'Encrypted backup db-backups/staging/',
      );
      const dockerLog = logText(harness.logPath);
      expect(dockerLog).toContain(
        '-e STAGING_RESET_RECOVERY_MODE=disposable',
      );
      expect(dockerLog).toContain('STAGING_RESET_BACKUP_OBJECT_KEY=');
      expect(dockerLog).toContain('STAGING_RESET_BACKUP_VERIFIED=');
      expect(dockerLog).not.toContain('RESTORE_DRILL_PASS');
      expect(logText(harness.backupLog)).toBe('');
      const stopAt = dockerLog.indexOf('stop app realtime worker');
      const resetAt = dockerLog.indexOf('staging-reset.ts --execute');
      const evidenceAt = dockerLog.indexOf('worker bun -e');
      const restartAt = dockerLog.indexOf(
        'up -d --wait garage app realtime worker',
      );
      expect(stopAt).toBeGreaterThanOrEqual(0);
      expect(resetAt).toBeGreaterThan(stopAt);
      expect(evidenceAt).toBeGreaterThan(resetAt);
      expect(restartAt).toBeGreaterThan(evidenceAt);
    } finally {
      harness.cleanup();
    }
  });

  test('backup mode still requires real backup and restore-drill evidence', () => {
    const harness = createResetHarness();
    try {
      const missing = runResetHarness(harness, harness.remoteScript, {
        STAGING_RESET_AUTHORIZED: '1',
        FORCE: '1',
      });
      expect(missing.status).not.toBe(0);
      expect(missing.stderr).toContain('missing');
      expect(missing.stderr).toContain('backup-db.sh');

      writeBackupFixtures(harness);
      const result = runResetHarness(harness, harness.remoteScript, {
        STAGING_RESET_AUTHORIZED: '1',
        STAGING_RESET_RECOVERY_MODE: 'backup',
        FORCE: '1',
      });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        'Encrypted backup db-backups/staging/20261225T000000Z.dump.enc verified by restore drill.',
      );
      const backupLog = logText(harness.backupLog);
      expect(backupLog).toContain('backup --env staging');
      expect(backupLog).toContain(
        'drill --env staging --key db-backups/staging/20261225T000000Z.dump.enc',
      );
      const dockerLog = logText(harness.logPath);
      expect(dockerLog).toContain(
        'STAGING_RESET_BACKUP_OBJECT_KEY=db-backups/staging/20261225T000000Z.dump.enc',
      );
      expect(dockerLog).toContain(
        'STAGING_RESET_BACKUP_VERIFIED=RESTORE_DRILL_PASS',
      );
      expect(dockerLog).toContain(
        '-e STAGING_RESET_RECOVERY_MODE=backup',
      );
    } finally {
      harness.cleanup();
    }
  });

  test.each(['', 'bogus'])(
    'rejects invalid recovery mode %j before destructive Docker actions',
    (mode) => {
      const harness = createResetHarness();
      try {
        const result = runResetHarness(harness, harness.remoteScript, {
          STAGING_RESET_AUTHORIZED: '1',
          STAGING_RESET_RECOVERY_MODE: mode,
          STORAGE_PURGE: '1',
          FORCE: '1',
        });
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain(
          'STAGING_RESET_RECOVERY_MODE must be backup or disposable',
        );
        expect(logText(harness.logPath)).toBe('');
      } finally {
        harness.cleanup();
      }
    },
  );

  test('disposable mode requires explicit storage purge', () => {
    const harness = createResetHarness();
    try {
      const result = runResetHarness(harness, harness.remoteScript, {
        STAGING_RESET_AUTHORIZED: '1',
        STAGING_RESET_RECOVERY_MODE: 'disposable',
        STORAGE_PURGE: '0',
        FORCE: '1',
      });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(
        'STAGING_RESET_RECOVERY_MODE=disposable requires STORAGE_PURGE=1',
      );
      expect(logText(harness.logPath)).toBe('');
    } finally {
      harness.cleanup();
    }
  });

  test.each([
    ['hostname', { FAKE_HOSTNAME: 'other-host' }, /unexpected host/],
    ['worker mount', { FAKE_BAD_MOUNT: '1' }, /does not mount iserve-staging-tmp-evidence/],
    ['missing worker', { FAKE_MISSING_WORKER: '1' }, /worker container is required/],
  ])(
    'disposable reset refuses %s mismatch before destructive actions',
    (_label, extraEnv, pattern) => {
      const harness = createResetHarness();
      try {
        const result = runResetHarness(harness, harness.remoteScript, {
          STAGING_RESET_AUTHORIZED: '1',
          STAGING_RESET_RECOVERY_MODE: 'disposable',
          STORAGE_PURGE: '1',
          FORCE: '1',
          ...extraEnv,
        });
        expect(result.status).not.toBe(0);
        expect(result.stderr).toMatch(pattern);
        const dockerLog = logText(harness.logPath);
        expect(dockerLog).not.toContain('stop app realtime worker');
        expect(dockerLog).not.toContain('staging-reset.ts --execute');
      } finally {
        harness.cleanup();
      }
    },
  );

  test('reset failure stays nonzero and never runs cleanup or restart success path', () => {
    const harness = createResetHarness();
    try {
      const result = runResetHarness(harness, harness.remoteScript, {
        STAGING_RESET_AUTHORIZED: '1',
        STAGING_RESET_RECOVERY_MODE: 'disposable',
        STORAGE_PURGE: '1',
        FORCE: '1',
        FAKE_FAIL_RESET: '1',
      });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(
        'simulated reset failure',
      );
      const dockerLog = logText(harness.logPath);
      expect(dockerLog).toContain('stop app realtime worker');
      expect(dockerLog).not.toContain('worker bun -e');
      expect(dockerLog).not.toContain(
        'up -d --wait garage app realtime worker',
      );
      expect(result.stdout).not.toContain('Staging reset complete.');
    } finally {
      harness.cleanup();
    }
  });

  test('local wrapper validates mode and forwards it over SSH', () => {
    const harness = createResetHarness();
    try {
      const empty = runResetHarness(harness, DB_RESET_SCRIPT, {
        STAGING_RESET_AUTHORIZED: '1',
        STAGING_RESET_RECOVERY_MODE: '',
        STORAGE_PURGE: '1',
        FORCE: '1',
      });
      expect(empty.status).not.toBe(0);
      expect(empty.stderr).toContain(
        'STAGING_RESET_RECOVERY_MODE must be backup or disposable',
      );
      expect(logText(harness.commandLog)).toBe('');

      const forwarded = runResetHarness(harness, DB_RESET_SCRIPT, {
        STAGING_RESET_AUTHORIZED: '1',
        STAGING_RESET_RECOVERY_MODE: 'disposable',
        STORAGE_PURGE: '1',
        FORCE: '1',
      });
      expect(forwarded.status).toBe(0);
      const commands = logText(harness.commandLog);
      expect(commands).toContain('scp -q deploy/scripts/db-reset-staging-remote.sh');
      expect(commands).toContain("STAGING_RESET_RECOVERY_MODE='disposable'");
      expect(commands).toContain("STORAGE_PURGE='1'");
      expect(commands).toContain("FORCE='1'");
    } finally {
      harness.cleanup();
    }
  });
});
