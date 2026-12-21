import { redactSecrets } from './config';
import { imageAvailable, runDocker } from './ownership';
import {
  TestEnvError,
  type CommandResult,
  type TestEnvConfig,
  type TestEnvMetadata,
  type TestEnvSecrets,
} from './types';

type TestEnvService = 'postgres' | 'garage';

const SUPPORTED_SERVICES: readonly TestEnvService[] = ['postgres', 'garage'];
const SERVICE_IMAGES: Record<TestEnvService, string> = {
  postgres: 'postgres:18.3-trixie',
  garage: 'dxflrs/garage:v2.6.0',
};
const DEFAULT_COMPOSE_TIMEOUT_MS = 120_000;
const DEFAULT_DOCKER_TIMEOUT_MS = 30_000;
const HEALTHY_POLL_MS = 300;

function redactOutput(text: string, secrets: TestEnvSecrets): string {
  const values: Record<string, string | undefined> = {
    postgresUser: secrets.postgresUser,
    postgresPassword: secrets.postgresPassword,
    postgresDatabase: secrets.postgresDatabase,
    garageRpcSecret: secrets.garageRpcSecret,
    garageAdminToken: secrets.garageAdminToken,
    s3AccessKeyId: secrets.s3AccessKeyId,
    s3SecretAccessKey: secrets.s3SecretAccessKey,
    garageBucket: secrets.garageBucket,
  };
  return redactSecrets(text, values);
}

function failureDetail(result: CommandResult, secrets: TestEnvSecrets): string {
  const detail = redactOutput(
    result.stderr.trim() || result.stdout.trim(),
    secrets,
  ).slice(0, 2000);
  return detail || 'no output';
}

export function composeBaseArgs(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
): string[] {
  return ['compose', '-p', metadata.composeProject, '-f', config.composeFile];
}

export function composeEnvironment(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
): Record<string, string> {
  void config;
  const environment: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'COMPOSE_PROJECT_NAME') {
      environment[key] = value;
    }
  }
  Object.assign(environment, {
    TEST_ENV_COMPOSE_PROJECT: metadata.composeProject,
    TEST_ENV_SLOT: metadata.slot,
    TEST_ENV_WORKTREE_HASH: metadata.worktreeHash,
    TEST_ENV_GENERATION: metadata.generation,
    TEST_ENV_ENVIRONMENT_ID: metadata.environmentId,
    TEST_ENV_PG_PORT: String(metadata.ports.postgres),
    TEST_ENV_GARAGE_S3_PORT: String(metadata.ports.garageS3),
    TEST_ENV_GARAGE_ADMIN_PORT: String(metadata.ports.garageAdmin),
    TEST_ENV_PG_VOLUME: metadata.volumes.postgres,
    TEST_ENV_GARAGE_META_VOLUME: metadata.volumes.garageMeta,
    TEST_ENV_GARAGE_DATA_VOLUME: metadata.volumes.garageData,
    TEST_ENV_NETWORK: metadata.network,
    POSTGRES_USER: secrets.postgresUser,
    POSTGRES_PASSWORD: secrets.postgresPassword,
    POSTGRES_DB: secrets.postgresDatabase,
    GARAGE_RPC_SECRET: secrets.garageRpcSecret,
    GARAGE_ADMIN_TOKEN: secrets.garageAdminToken,
    GARAGE_DEFAULT_ACCESS_KEY: secrets.s3AccessKeyId,
    GARAGE_DEFAULT_SECRET_KEY: secrets.s3SecretAccessKey,
    GARAGE_DEFAULT_BUCKET: secrets.garageBucket,
  });
  return environment;
}

async function runProcess(
  cmd: string[],
  options: {
    cwd?: string;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
  } = {},
): Promise<CommandResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_DOCKER_TIMEOUT_MS;
  const proc = Bun.spawn({
    cmd,
    cwd: options.cwd,
    env: options.env,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  let timedOut = false;
  const termTimer = setTimeout(() => {
    timedOut = true;
    proc.kill('SIGTERM');
  }, timeoutMs);
  const killTimer = setTimeout(() => {
    if (timedOut) proc.kill('SIGKILL');
  }, timeoutMs + 5_000);
  try {
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return timedOut
      ? {
          code: 124,
          stdout,
          stderr: `${stderr}\ncommand timed out after ${timeoutMs}ms`.trim(),
        }
      : { code, stdout, stderr };
  } finally {
    clearTimeout(termTimer);
    clearTimeout(killTimer);
  }
}

export async function runCompose(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  args: string[],
  options: { timeoutMs?: number } = {},
): Promise<CommandResult> {
  const result = await runProcess(
    ['docker', ...composeBaseArgs(config, metadata), ...args],
    {
      cwd: config.rootDir,
      env: composeEnvironment(config, metadata, secrets),
      timeoutMs: options.timeoutMs ?? DEFAULT_COMPOSE_TIMEOUT_MS,
    },
  );
  return {
    code: result.code,
    stdout: redactOutput(result.stdout, secrets),
    stderr: redactOutput(result.stderr, secrets),
  };
}

export function assertLocalImages(services: TestEnvService[]): void {
  for (const service of services) {
    if (!SUPPORTED_SERVICES.includes(service)) {
      throw new TestEnvError(
        `Unsupported test-environment service: ${service}`,
      );
    }
    const image = SERVICE_IMAGES[service];
    if (!imageAvailable(image)) {
      throw new TestEnvError(
        `Docker image ${image} is not available locally. Load it first; the test environment never pulls images.`,
      );
    }
  }
}

export async function composeUp(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  services: TestEnvService[],
): Promise<void> {
  if (services.length === 0) {
    throw new TestEnvError('At least one test-environment service is required');
  }
  assertLocalImages(services);
  const result = await runCompose(
    config,
    metadata,
    secrets,
    [
      'up',
      '-d',
      '--pull',
      'never',
      '--wait',
      '--wait-timeout',
      '120',
      ...services,
    ],
    { timeoutMs: DEFAULT_COMPOSE_TIMEOUT_MS + 60_000 },
  );
  if (result.code !== 0) {
    throw new TestEnvError(
      `Failed to start test-environment services (${services.join(', ')}): ${failureDetail(result, secrets)}`,
    );
  }
}

export async function composeDown(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  options: { removeVolumes: boolean },
): Promise<void> {
  const args = ['down', '--remove-orphans', '--timeout', '20'];
  if (options.removeVolumes) args.push('--volumes');
  const result = await runCompose(config, metadata, secrets, args);
  if (result.code !== 0) {
    throw new TestEnvError(
      `Failed to stop test-environment services: ${failureDetail(result, secrets)}`,
    );
  }
}

export interface ServiceStatus {
  state: string;
  health: string | null;
  containerName?: string;
}

function serviceFilters(metadata: TestEnvMetadata, service: string): string[] {
  return [
    `label=com.docker.compose.project=${metadata.composeProject}`,
    `label=com.docker.compose.service=${service}`,
  ];
}

export async function getServiceStatus(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  service: TestEnvService,
): Promise<ServiceStatus> {
  void config;
  const [projectFilter, serviceFilter] = serviceFilters(metadata, service);
  const listing = runDocker([
    'ps',
    '-a',
    '--filter',
    projectFilter,
    '--filter',
    serviceFilter,
    '--format',
    '{{.ID}}',
  ]);
  if (listing.code !== 0) {
    throw new TestEnvError(
      `Failed to list the ${service} container: ${listing.stderr.trim() || 'docker ps failed'}`,
    );
  }
  const ids = listing.stdout.split(/\s+/).filter(Boolean);
  if (ids.length === 0) return { state: 'absent', health: null };
  if (ids.length > 1) {
    throw new TestEnvError(
      `Multiple containers match ${service} in compose project ${metadata.composeProject}`,
    );
  }
  const inspected = runDocker([
    'inspect',
    '--format',
    '{{.State.Status}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}|{{.Name}}',
    ids[0],
  ]);
  if (inspected.code !== 0) {
    throw new TestEnvError(
      `Failed to inspect the ${service} container: ${inspected.stderr.trim() || 'docker inspect failed'}`,
    );
  }
  const [state = 'unknown', health = 'none', name = ''] = inspected.stdout
    .trim()
    .split('|');
  return {
    state,
    health: health === 'none' ? null : health,
    containerName: name.replace(/^\//, '') || undefined,
  };
}

export async function waitForHealthy(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  service: TestEnvService,
  timeoutMs = 90_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last = 'unknown';
  while (Date.now() < deadline) {
    const status = await getServiceStatus(config, metadata, service);
    last = `${status.state}${status.health ? `/${status.health}` : ''}`;
    if (
      status.state === 'running' &&
      (status.health === 'healthy' || status.health === null)
    ) {
      return;
    }
    await Bun.sleep(HEALTHY_POLL_MS);
  }
  throw new TestEnvError(
    `Timed out after ${timeoutMs}ms waiting for ${service} to become healthy (last status: ${last}). Check docker compose logs for compose project ${metadata.composeProject}.`,
  );
}

export function verifyPublishedBindings(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  service: string,
): { ok: boolean; issues: string[] } {
  void config;
  if (service !== 'postgres' && service !== 'garage') {
    return {
      ok: false,
      issues: [`Unsupported test-environment service: ${service}`],
    };
  }
  const [projectFilter, serviceFilter] = serviceFilters(metadata, service);
  const listing = runDocker([
    'ps',
    '-a',
    '--filter',
    projectFilter,
    '--filter',
    serviceFilter,
    '--format',
    '{{.ID}}',
  ]);
  if (listing.code !== 0) {
    return {
      ok: false,
      issues: [
        `Failed to list the ${service} container: ${listing.stderr.trim() || 'docker ps failed'}`,
      ],
    };
  }
  const ids = listing.stdout.split(/\s+/).filter(Boolean);
  if (ids.length === 0) {
    return { ok: false, issues: [`${service} container is absent`] };
  }
  if (ids.length > 1) {
    return {
      ok: false,
      issues: [
        `Multiple containers match ${service} in compose project ${metadata.composeProject}`,
      ],
    };
  }
  const published = runDocker(['port', ids[0]]);
  if (published.code !== 0) {
    return {
      ok: false,
      issues: [
        `Failed to read published ports for ${service}: ${published.stderr.trim() || 'docker port failed'}`,
      ],
    };
  }
  const mappings = new Map<string, string[]>();
  for (const line of published.stdout.split('\n')) {
    const match = /^(\d+)\/(?:tcp|udp) -> (.+)$/.exec(line.trim());
    if (!match) continue;
    const addresses = mappings.get(match[1]) ?? [];
    addresses.push(match[2].trim());
    mappings.set(match[1], addresses);
  }
  const expected: Array<[string, number]> =
    service === 'postgres'
      ? [['5432', metadata.ports.postgres]]
      : [
          ['3900', metadata.ports.garageS3],
          ['3903', metadata.ports.garageAdmin],
        ];
  const issues: string[] = [];
  const expectedPorts = new Set(expected.map(([port]) => port));
  for (const [containerPort, addresses] of mappings) {
    if (!expectedPorts.has(containerPort)) {
      issues.push(
        `${service} publishes unexpected container port ${containerPort}: ${addresses.join(', ')}`,
      );
    }
  }
  for (const [containerPort, expectedPort] of expected) {
    const addresses = mappings.get(containerPort) ?? [];
    const wanted = `127.0.0.1:${expectedPort}`;
    if (addresses.length === 0) {
      issues.push(
        `${service} does not publish container port ${containerPort}`,
      );
    } else if (addresses.length > 1) {
      issues.push(
        `${service} container port ${containerPort} has multiple bindings: ${addresses.join(', ')}`,
      );
    } else if (addresses[0] !== wanted) {
      issues.push(
        `${service} container port ${containerPort} must bind ${wanted}, got ${addresses[0]}`,
      );
    }
  }
  return { ok: issues.length === 0, issues };
}
