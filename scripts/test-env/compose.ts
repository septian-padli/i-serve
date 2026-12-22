import { redactSecrets } from './config';
import { imageAvailable, runDocker } from './ownership';
import {
  TestEnvError,
  type CommandResult,
  type TestEnvConfig,
  type TestEnvMetadata,
  type TestEnvPorts,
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

export interface PublishedBinding {
  containerPort: number;
  protocol: 'tcp';
  hostIp: '127.0.0.1';
  hostPort: number;
}

export interface ParsedPublishedBindings {
  ok: boolean;
  issues: string[];
  bindings: PublishedBinding[];
}

const PUBLISHED_PORT_KEY = /^(\d+)\/(tcp|udp)$/;
const LOOPBACK_HOST = '127.0.0.1';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parsePublishedBindings(
  value: unknown,
): ParsedPublishedBindings {
  const issues: string[] = [];
  const bindings: PublishedBinding[] = [];
  if (!isPlainObject(value)) {
    return {
      ok: false,
      issues: ['published ports must be a JSON object'],
      bindings,
    };
  }
  const entries = Object.entries(value);
  if (entries.length === 0) {
    return {
      ok: false,
      issues: ['published ports object is empty'],
      bindings,
    };
  }
  for (const [key, raw] of entries) {
    const keyMatch = PUBLISHED_PORT_KEY.exec(key);
    if (!keyMatch || keyMatch[0] !== key) {
      issues.push(`malformed container port key "${key}"`);
      continue;
    }
    const containerPort = Number(keyMatch[1]);
    const protocol = keyMatch[2];
    if (protocol !== 'tcp') {
      issues.push(`unsupported protocol in container port key "${key}"`);
      continue;
    }
    if (
      !Number.isSafeInteger(containerPort) ||
      containerPort < 1 ||
      containerPort > 65535
    ) {
      issues.push(`invalid container port in key "${key}"`);
      continue;
    }
    if (!Array.isArray(raw)) {
      issues.push(`binding list for ${key} must be an array`);
      continue;
    }
    if (raw.length === 0) {
      issues.push(`binding list for ${key} is empty`);
      continue;
    }
    if (raw.length > 1) {
      issues.push(
        `${key} has ${raw.length} bindings; exactly one loopback binding is required`,
      );
      continue;
    }
    const entry = raw[0];
    if (!isPlainObject(entry)) {
      issues.push(`binding for ${key} must be an object`);
      continue;
    }
    let valid = true;
    const hostIp = entry.HostIp;
    if (hostIp !== LOOPBACK_HOST) {
      issues.push(
        `${key} HostIp must be ${LOOPBACK_HOST}, got ${JSON.stringify(hostIp) ?? 'missing'}`,
      );
      valid = false;
    }
    const hostPortRaw = entry.HostPort;
    if (typeof hostPortRaw !== 'string' || !/^\d+$/.test(hostPortRaw)) {
      issues.push(
        `${key} HostPort must be a non-empty decimal string, got ${JSON.stringify(hostPortRaw) ?? 'missing'}`,
      );
      valid = false;
    } else {
      const hostPort = Number(hostPortRaw);
      if (!Number.isSafeInteger(hostPort) || hostPort < 1 || hostPort > 65535) {
        issues.push(`${key} HostPort ${hostPortRaw} is outside 1-65535`);
        valid = false;
      }
      if (valid) {
        bindings.push({
          containerPort,
          protocol: 'tcp',
          hostIp: LOOPBACK_HOST,
          hostPort,
        });
      }
    }
  }
  return { ok: issues.length === 0, issues, bindings };
}

function expectedPublishedBindings(
  service: string,
  ports: TestEnvPorts,
): Array<{ key: string; containerPort: number; expectedPort: number }> | null {
  if (service === 'postgres') {
    return [
      {
        key: '5432/tcp',
        containerPort: 5432,
        expectedPort: ports.postgres,
      },
    ];
  }
  if (service === 'garage') {
    return [
      {
        key: '3900/tcp',
        containerPort: 3900,
        expectedPort: ports.garageS3,
      },
      {
        key: '3903/tcp',
        containerPort: 3903,
        expectedPort: ports.garageAdmin,
      },
    ];
  }
  return null;
}

export function evaluatePublishedBindings(
  service: string,
  ports: TestEnvPorts,
  portsValue: unknown,
): { ok: boolean; issues: string[] } {
  const expected = expectedPublishedBindings(service, ports);
  if (!expected) {
    return {
      ok: false,
      issues: [`Unsupported test-environment service: ${service}`],
    };
  }
  const parsed = parsePublishedBindings(portsValue);
  const issues = [...parsed.issues];
  const publishedPorts = new Set(
    parsed.bindings.map((binding) => binding.containerPort),
  );
  const expectedByPort = new Map(
    expected.map((item) => [item.containerPort, item]),
  );
  for (const binding of parsed.bindings) {
    const match = expectedByPort.get(binding.containerPort);
    if (!match) {
      issues.push(
        `${service} publishes unexpected container port ${binding.containerPort}/${binding.protocol}: ${binding.hostIp}:${binding.hostPort}`,
      );
      continue;
    }
    if (binding.hostPort !== match.expectedPort) {
      issues.push(
        `${service} container port ${match.key} must bind ${LOOPBACK_HOST}:${match.expectedPort}, got ${binding.hostIp}:${binding.hostPort}`,
      );
    }
  }
  for (const item of expected) {
    if (!publishedPorts.has(item.containerPort)) {
      issues.push(`${service} does not publish container port ${item.key}`);
    }
  }
  return { ok: issues.length === 0, issues };
}

export function verifyPublishedBindings(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  service: string,
  docker: (args: string[]) => CommandResult = runDocker,
): { ok: boolean; issues: string[] } {
  void config;
  if (service !== 'postgres' && service !== 'garage') {
    return {
      ok: false,
      issues: [`Unsupported test-environment service: ${service}`],
    };
  }
  const [projectFilter, serviceFilter] = serviceFilters(metadata, service);
  const listing = docker([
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
  const inspected = docker([
    'inspect',
    '--format',
    '{{json .NetworkSettings.Ports}}',
    ids[0],
  ]);
  if (inspected.code !== 0) {
    return {
      ok: false,
      issues: [
        `Failed to inspect published ports for ${service}: ${inspected.stderr.trim() || 'docker inspect failed'}`,
      ],
    };
  }
  let portsValue: unknown;
  try {
    portsValue = JSON.parse(inspected.stdout);
  } catch {
    return {
      ok: false,
      issues: [
        `Failed to parse published ports JSON for ${service}: ${inspected.stdout.trim().slice(0, 200) || 'empty output'}`,
      ],
    };
  }
  return evaluatePublishedBindings(service, metadata.ports, portsValue);
}
