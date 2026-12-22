import { spawnSync } from 'node:child_process';
import { baseEnv, R02_DB_PORT, R02_POSTGRES_CONTAINER } from './lib';

/**
 * Ensures the dedicated R02 PostgreSQL container is running. It is isolated on
 * loopback port ${R02_DB_PORT} with pg_stat_statements preloaded and never shares volumes
 * or ports with the development/test Compose databases.
 */
const env = baseEnv();
const user = env.POSTGRES_USER?.trim() || 'iserve';
const password = env.POSTGRES_PASSWORD ?? '';
if (!password) throw new Error('POSTGRES_PASSWORD is required');

function docker(args: string[], input?: string) {
  return spawnSync('docker', args, { encoding: 'utf8', input });
}

const inspect = docker([
  'inspect',
  '-f',
  '{{.State.Running}}',
  R02_POSTGRES_CONTAINER,
]);
if (inspect.status === 0 && inspect.stdout.trim() === 'true') {
  console.log(
    `PostgreSQL container already running: ${R02_POSTGRES_CONTAINER}`,
  );
  process.exit(0);
}
if (inspect.status === 0) {
  const start = docker(['start', R02_POSTGRES_CONTAINER]);
  if (start.status !== 0) {
    console.error(start.stderr.trim());
    process.exit(1);
  }
  console.log(`Started PostgreSQL container: ${R02_POSTGRES_CONTAINER}`);
  process.exit(0);
}

const create = spawnSync(
  'docker',
  [
    'run',
    '-d',
    '--name',
    R02_POSTGRES_CONTAINER,
    '--rm',
    '-p',
    `127.0.0.1:${R02_DB_PORT}:5432`,
    '-e',
    `POSTGRES_USER=${user}`,
    '-e',
    `POSTGRES_PASSWORD=${password}`,
    '-e',
    'POSTGRES_DB=iserve',
    'postgres:18.3-trixie',
    '-c',
    'shared_preload_libraries=pg_stat_statements',
    '-c',
    'pg_stat_statements.track=all',
  ],
  { encoding: 'utf8' },
);
if (create.status !== 0) {
  console.error(create.stderr.trim().slice(0, 500));
  process.exit(1);
}
console.log(`Created PostgreSQL container: ${R02_POSTGRES_CONTAINER}`);
