import { isLoopbackTarget, parseDatabaseTarget } from './guard';

type SeedEnvironment = Record<string, string | undefined>;

/** Fail closed unless the full dataset points at this checkout's local Compose services. */
export function assertFullLocalSeedEnvironment(
  env: SeedEnvironment = process.env,
  options: { requireStorage?: boolean } = {},
): void {
  if (env.NODE_ENV === 'production') {
    throw new Error('Full local seeding refuses NODE_ENV=production');
  }

  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const database = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
  const expectedDatabase = env.POSTGRES_DB || 'iserve';
  const expectedDatabasePort = env.POSTGRES_DEV_PORT || '5434';
  const parsedUrl = new URL(databaseUrl);
  const username = decodeURIComponent(parsedUrl.username);
  const expectedUser = env.POSTGRES_USER || 'iserve';
  if (
    !isLoopbackTarget(database) ||
    database.database !== 'iserve' ||
    expectedDatabase !== 'iserve' ||
    database.port !== expectedDatabasePort ||
    username !== expectedUser
  ) {
    throw new Error(
      'Full local seeding requires the configured loopback Compose database iserve on POSTGRES_DEV_PORT',
    );
  }

  if (options.requireStorage === false) return;

  if ((env.ASSET_STORAGE_DRIVER || 'mock') !== 's3') {
    throw new Error(
      'Full local seeding requires persistent Garage storage (ASSET_STORAGE_DRIVER=s3)',
    );
  }
  const endpointValue = env.S3_ENDPOINT;
  if (!endpointValue)
    throw new Error('S3_ENDPOINT is required for local Garage');
  let endpoint: URL;
  try {
    endpoint = new URL(endpointValue);
  } catch {
    throw new Error('S3_ENDPOINT must be a valid local Garage URL');
  }
  const storageTarget = parseDatabaseTarget(
    `postgresql://local@${endpoint.hostname}:${endpoint.port || '80'}/placeholder`,
    'S3_ENDPOINT',
  );
  if (
    !['http:', 'https:'].includes(endpoint.protocol) ||
    endpoint.pathname !== '/' ||
    endpoint.username !== '' ||
    endpoint.password !== '' ||
    endpoint.search !== '' ||
    endpoint.hash !== '' ||
    !isLoopbackTarget(storageTarget) ||
    endpoint.port !== (env.GARAGE_S3_PORT || '3900') ||
    (env.S3_BUCKET || '') !== 'iserve-dev-assets'
  ) {
    throw new Error(
      'Full local seeding requires the configured loopback Garage endpoint and iserve-dev-assets bucket',
    );
  }

  const modes = [
    env.AI_LIVE_MODE || env.AI_PROVIDER_MODE || 'mock',
    env.AI_EVALUATOR_MODE || env.AI_PROVIDER_MODE || 'mock',
    env.AI_SPEECH_MODE || env.AI_PROVIDER_MODE || 'mock',
    env.AI_TTS_MODE || env.AI_PROVIDER_MODE || 'mock',
  ];
  if (modes.some((mode) => mode !== 'mock')) {
    throw new Error(
      'Full local seeding requires mock mode for every AI capability',
    );
  }
}
