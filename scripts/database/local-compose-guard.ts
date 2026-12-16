import { resolve } from 'node:path';

type SpawnResult = { exitCode: number; stdout: Uint8Array };

function runDocker(args: string[]): SpawnResult {
  const result = Bun.spawnSync({
    cmd: ['docker', ...args],
    stdout: 'pipe',
    stderr: 'ignore',
  });
  return { exitCode: result.exitCode, stdout: result.stdout };
}

function output(result: SpawnResult): string {
  return new TextDecoder().decode(result.stdout).trim();
}

function requireCommand(args: string[], detail: string): string {
  const result = runDocker(args);
  if (result.exitCode !== 0) throw new Error(detail);
  return output(result);
}

function readLabels(containerId: string): Record<string, string> {
  const raw = requireCommand(
    ['inspect', '--format', '{{json .Config.Labels}}', containerId],
    'Could not inspect local Compose container labels; verify Docker is running',
  );
  try {
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    throw new Error(
      'Local Compose container returned invalid identity metadata',
    );
  }
}

function readContainerEnvironment(containerId: string): string[] {
  const raw = requireCommand(
    ['inspect', '--format', '{{json .Config.Env}}', containerId],
    'Could not inspect local Compose database configuration',
  );
  try {
    return JSON.parse(raw) as string[];
  } catch {
    throw new Error(
      'Local Compose database returned invalid configuration metadata',
    );
  }
}

function assertContainerIdentity(
  containerId: string,
  service: string,
  image: string,
  project: string,
): void {
  const labels = readLabels(containerId);
  if (
    labels['com.docker.compose.project'] !== project ||
    labels['com.docker.compose.service'] !== service ||
    labels['com.docker.compose.project.config_files'] !==
      resolve('compose.yaml')
  ) {
    throw new Error(
      `Expected the ${service} container from this checkout's Compose project ${project}`,
    );
  }
  const actualImage = requireCommand(
    ['inspect', '--format', '{{.Config.Image}}', containerId],
    `Could not inspect the ${service} container image`,
  );
  if (actualImage !== image) {
    throw new Error(
      `Unexpected ${service} container image; refusing local seed target`,
    );
  }
}

function assertPublishedPort(
  containerId: string,
  internalPort: string,
  externalPort: string,
  service: string,
): void {
  const mappings = requireCommand(
    ['port', containerId, `${internalPort}/tcp`],
    `The ${service} container has no published local port; start it with Docker Compose`,
  );
  if (
    !mappings
      .split('\n')
      .some((mapping) =>
        ['127.0.0.1', '[::1]'].some(
          (host) => mapping.trim() === `${host}:${externalPort}`,
        ),
      )
  ) {
    throw new Error(
      `The ${service} container is not bound to the expected loopback port`,
    );
  }
}

/** Proves the loopback URL resolves to this checkout's expected Compose services. */
export function assertLocalComposeTargets(
  options: { requireStorage?: boolean } = {},
): void {
  if (process.env.COMPOSE_FILE) {
    throw new Error('Full local seeding refuses a custom COMPOSE_FILE');
  }
  const project = process.env.COMPOSE_PROJECT_NAME || 'iserve-foundation';
  const databaseId = requireCommand(
    ['compose', 'ps', '--status', 'running', '-q', 'postgres-dev'],
    'Local postgres-dev Compose service is not running; start `docker compose up -d --wait postgres-dev`',
  ).split('\n')[0];
  if (!databaseId)
    throw new Error('Local postgres-dev Compose service is not running');
  assertContainerIdentity(
    databaseId,
    'postgres-dev',
    'postgres:18.3-trixie',
    project,
  );
  assertPublishedPort(
    databaseId,
    '5432',
    process.env.POSTGRES_DEV_PORT || '5434',
    'postgres-dev',
  );
  const databaseEnvironment = readContainerEnvironment(databaseId);
  if (
    !databaseEnvironment.includes('POSTGRES_DB=iserve') ||
    !databaseEnvironment.includes('POSTGRES_USER=iserve')
  ) {
    throw new Error(
      'Local Compose PostgreSQL is not configured for the iserve development database',
    );
  }

  if (options.requireStorage === false) return;
  const garageId = requireCommand(
    ['compose', 'ps', '--status', 'running', '-q', 'garage-dev'],
    'Local garage-dev Compose service is not running; run `make garage-up`',
  ).split('\n')[0];
  if (!garageId)
    throw new Error('Local garage-dev Compose service is not running');
  assertContainerIdentity(
    garageId,
    'garage-dev',
    'dxflrs/garage:v2.6.0',
    project,
  );
  assertPublishedPort(
    garageId,
    '3900',
    process.env.GARAGE_S3_PORT || '3900',
    'garage-dev',
  );
}
