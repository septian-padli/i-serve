import { expectedLabels } from './config';
import { TEST_ENV_LABELS, TestEnvError } from './types';
import type {
  CommandResult,
  EnvRecord,
  TestEnvConfig,
  TestEnvMetadata,
} from './types';

const DEFAULT_DOCKER_TIMEOUT_MS = 15_000;
const COMPOSE_PROJECT_LABEL = 'com.docker.compose.project';
const COMPOSE_SERVICE_LABEL = 'com.docker.compose.service';
const FORBIDDEN_PROJECTS: Record<string, true> = {
  default: true,
  dev: true,
  development: true,
  prod: true,
  production: true,
  iserve: true,
  'iserve-foundation': true,
};
const PROJECT_NAME = /^[a-z0-9][a-z0-9_-]*$/;

export interface OwnedContainer {
  id: string;
  name: string;
  service: string;
  state: string;
  labels: Record<string, string>;
}

export interface OwnedVolume {
  name: string;
  labels: Record<string, string>;
}

export interface OwnershipReport {
  ok: boolean;
  issues: string[];
  containers: OwnedContainer[];
  volumes: OwnedVolume[];
  networks: OwnedVolume[];
}

export function runDocker(
  args: string[],
  options: { env?: EnvRecord; timeoutMs?: number } = {},
): CommandResult {
  const timeoutMs = options.timeoutMs ?? DEFAULT_DOCKER_TIMEOUT_MS;
  const result = Bun.spawnSync(['docker', ...args], {
    env: options.env ?? process.env,
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
  });
  const stdout = result.stdout.toString();
  const stderr = result.stderr.toString();
  const code = result.exitCode ?? (result.signalCode ? 124 : 1);
  return {
    code,
    stdout,
    stderr:
      result.signalCode && stderr.trim() === ''
        ? `docker ${args[0] ?? ''} timed out after ${timeoutMs}ms`
        : stderr,
  };
}

export function dockerAvailable(): boolean {
  const result = runDocker(['version', '--format', '{{.Server.Version}}'], {
    timeoutMs: 10_000,
  });
  return result.code === 0 && result.stdout.trim() !== '';
}

export function imageAvailable(image: string): boolean {
  const result = runDocker(['image', 'inspect', image], { timeoutMs: 10_000 });
  return result.code === 0;
}

export function assertSafeComposeProject(project: string): void {
  if (project.trim() === '') {
    throw new TestEnvError('Compose project name must not be empty');
  }
  if (!PROJECT_NAME.test(project)) {
    throw new TestEnvError(
      `Unsafe compose project name "${project}": use lowercase letters, digits, hyphens and underscores, starting with a letter or digit`,
    );
  }
  if (FORBIDDEN_PROJECTS[project] === true) {
    throw new TestEnvError(
      `Compose project "${project}" belongs to a shared or development environment; refusing to manage it`,
    );
  }
}

export function validateOwnershipLabels(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  labels: Record<string, string>,
  resourceName: string,
): string[] {
  const expected = expectedLabels(config, metadata);
  const issues: string[] = [];
  for (const [key, value] of Object.entries(expected)) {
    const actual = labels[key];
    if (actual === undefined) {
      issues.push(`${resourceName}: missing label ${key}`);
    } else if (actual !== value) {
      issues.push(
        `${resourceName}: label ${key} is "${actual}", expected "${value}"`,
      );
    }
  }
  return issues;
}

export function validateComposeProjectLabel(
  labels: Record<string, string>,
  composeProject: string,
  resourceName: string,
): string[] {
  const project = labels[COMPOSE_PROJECT_LABEL];
  if (project === undefined) {
    return [`${resourceName}: missing label ${COMPOSE_PROJECT_LABEL}`];
  }
  if (project !== composeProject) {
    return [
      `${resourceName}: belongs to compose project "${project}", expected "${composeProject}"`,
    ];
  }
  return [];
}

function metadataIdentityIssues(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
): string[] {
  const issues: string[] = [];
  if (metadata.slot !== config.slot) {
    issues.push(
      `metadata slot "${metadata.slot}" does not match selected slot "${config.slot}"`,
    );
  }
  if (metadata.worktreePath !== config.rootDir) {
    issues.push(
      `metadata worktree path "${metadata.worktreePath}" does not match "${config.rootDir}"`,
    );
  }
  if (metadata.worktreeHash !== config.worktreeHash) {
    issues.push(
      `metadata worktree hash "${metadata.worktreeHash}" does not match "${config.worktreeHash}"`,
    );
  }
  if (metadata.composeProject !== config.composeProject) {
    issues.push(
      `metadata compose project "${metadata.composeProject}" does not match "${config.composeProject}"`,
    );
  }
  return issues;
}

export function evaluateOwnership(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  snapshot: {
    containers: OwnedContainer[];
    volumes: OwnedVolume[];
    networks: OwnedVolume[];
  },
): OwnershipReport {
  const issues: string[] = metadataIdentityIssues(config, metadata);
  try {
    assertSafeComposeProject(config.composeProject);
  } catch (error) {
    issues.push(error instanceof Error ? error.message : String(error));
  }
  const expectedVolumeNames = new Set(Object.values(metadata.volumes));

  for (const container of snapshot.containers) {
    const resourceName = `container ${container.name || container.id}`;
    issues.push(
      ...validateOwnershipLabels(
        config,
        metadata,
        container.labels,
        resourceName,
      ),
      ...validateComposeProjectLabel(
        container.labels,
        config.composeProject,
        resourceName,
      ),
    );
  }
  for (const volume of snapshot.volumes) {
    const resourceName = `volume ${volume.name}`;
    issues.push(
      ...validateOwnershipLabels(config, metadata, volume.labels, resourceName),
      ...validateComposeProjectLabel(
        volume.labels,
        config.composeProject,
        resourceName,
      ),
    );
    if (!expectedVolumeNames.has(volume.name)) {
      issues.push(
        `volume ${volume.name}: unexpected volume for this environment`,
      );
    }
  }
  for (const network of snapshot.networks) {
    const resourceName = `network ${network.name}`;
    issues.push(
      ...validateOwnershipLabels(
        config,
        metadata,
        network.labels,
        resourceName,
      ),
      ...validateComposeProjectLabel(
        network.labels,
        config.composeProject,
        resourceName,
      ),
    );
    if (network.name !== metadata.network) {
      issues.push(
        `network ${network.name}: unexpected network for this environment`,
      );
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    containers: snapshot.containers,
    volumes: snapshot.volumes,
    networks: snapshot.networks,
  };
}

function parseLabels(value: unknown): Record<string, string> {
  if (typeof value === 'string') {
    const labels: Record<string, string> = {};
    for (const entry of value.split(',')) {
      const index = entry.indexOf('=');
      if (index > 0) labels[entry.slice(0, index)] = entry.slice(index + 1);
    }
    return labels;
  }
  if (typeof value === 'object' && value !== null) {
    const labels: Record<string, string> = {};
    for (const [key, label] of Object.entries(value)) {
      if (typeof label === 'string') labels[key] = label;
    }
    return labels;
  }
  return {};
}

function relevantLabels(
  labels: Record<string, string>,
): Record<string, string> {
  const keep = [
    COMPOSE_PROJECT_LABEL,
    COMPOSE_SERVICE_LABEL,
    ...Object.values(TEST_ENV_LABELS),
  ];
  return Object.fromEntries(
    Object.entries(labels).filter(([key]) => keep.includes(key)),
  );
}

function parseJsonLines(output: string): Record<string, unknown>[] {
  const records: Record<string, unknown>[] = [];
  for (const line of output.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '') continue;
    try {
      const value: unknown = JSON.parse(trimmed);
      if (typeof value === 'object' && value !== null) {
        records.push(value as Record<string, unknown>);
      }
    } catch {
      throw new TestEnvError(
        `Unexpected Docker output: ${trimmed.slice(0, 200)}`,
      );
    }
  }
  return records;
}

export function getComposeContainers(config: TestEnvConfig): OwnedContainer[] {
  assertSafeComposeProject(config.composeProject);
  const result = runDocker([
    'ps',
    '-a',
    '--filter',
    `label=${COMPOSE_PROJECT_LABEL}=${config.composeProject}`,
    '--format',
    '{{json .}}',
  ]);
  if (result.code !== 0) {
    throw new TestEnvError(
      `docker ps failed: ${result.stderr.trim() || result.stdout.trim()}`,
    );
  }
  return parseJsonLines(result.stdout).map((record) => ({
    id: String(record.ID ?? ''),
    name: String(record.Names ?? ''),
    service: String(record.Service ?? ''),
    state: String(record.State ?? record.Status ?? ''),
    labels: relevantLabels(parseLabels(record.Labels)),
  }));
}

export type InspectedResourcesResult =
  { ok: true; resources: OwnedVolume[] } | { ok: false; issue: string };

export function parseInspectedResources(
  kind: 'volume' | 'network',
  fallbackName: string,
  stdout: string,
): InspectedResourcesResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return {
      ok: false,
      issue: `Unexpected docker ${kind} inspect output for ${fallbackName}`,
    };
  }
  if (!Array.isArray(parsed)) {
    return {
      ok: false,
      issue: `Unexpected docker ${kind} inspect output for ${fallbackName}: expected a JSON array`,
    };
  }
  if (parsed.length === 0) {
    return {
      ok: false,
      issue: `Unexpected docker ${kind} inspect output for ${fallbackName}: expected one resource entry`,
    };
  }
  const resources: OwnedVolume[] = [];
  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return {
        ok: false,
        issue: `Unexpected docker ${kind} inspect output for ${fallbackName}: resource entry must be an object`,
      };
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.Name !== 'string' || record.Name.trim() === '') {
      return {
        ok: false,
        issue: `Unexpected docker ${kind} inspect output for ${fallbackName}: resource entry is missing its Name`,
      };
    }
    resources.push({
      name: record.Name,
      labels: relevantLabels(parseLabels(record.Labels)),
    });
  }
  if (!resources.some((resource) => resource.name === fallbackName)) {
    return {
      ok: false,
      issue: `Unexpected docker ${kind} inspect output for ${fallbackName}: response does not contain the requested resource`,
    };
  }
  return { ok: true, resources };
}

function inspectResources(
  kind: 'volume' | 'network',
  names: string[],
  composeProject: string,
  issues: string[],
): OwnedVolume[] {
  const resources = new Map<string, OwnedVolume>();

  const inspect = (name: string): void => {
    if (resources.has(name)) return;
    const result = runDocker([kind, 'inspect', name]);
    if (result.code !== 0) {
      const detail = (result.stderr.trim() || result.stdout.trim()).slice(
        0,
        500,
      );
      if (!/no such (volume|network)|not found/i.test(detail)) {
        issues.push(
          `failed to inspect ${kind} ${name}: ${detail || 'docker inspect failed'}`,
        );
      }
      return;
    }
    const parsed = parseInspectedResources(kind, name, result.stdout);
    if (!parsed.ok) {
      issues.push(parsed.issue);
      return;
    }
    for (const resource of parsed.resources) {
      resources.set(resource.name, resource);
    }
  };

  for (const name of names) inspect(name);

  const listed = runDocker([
    kind,
    'ls',
    '--filter',
    `label=${COMPOSE_PROJECT_LABEL}=${composeProject}`,
    '--format',
    '{{.Name}}',
  ]);
  if (listed.code !== 0) {
    const detail = (listed.stderr.trim() || listed.stdout.trim()).slice(0, 500);
    issues.push(
      `failed to list ${kind}s: ${detail || `docker ${kind} ls failed`}`,
    );
  } else {
    for (const name of listed.stdout.split('\n')) {
      const trimmed = name.trim();
      if (trimmed !== '') inspect(trimmed);
    }
  }
  return [...resources.values()];
}

export function verifyOwnership(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
): OwnershipReport {
  const identityIssues = metadataIdentityIssues(config, metadata);
  if (identityIssues.length > 0) {
    return {
      ok: false,
      issues: identityIssues,
      containers: [],
      volumes: [],
      networks: [],
    };
  }
  assertSafeComposeProject(config.composeProject);
  const containers = getComposeContainers(config);
  const inspectionIssues: string[] = [];
  const volumes = inspectResources(
    'volume',
    Object.values(metadata.volumes),
    config.composeProject,
    inspectionIssues,
  );
  const networks = inspectResources(
    'network',
    [metadata.network],
    config.composeProject,
    inspectionIssues,
  );
  const report = evaluateOwnership(config, metadata, {
    containers,
    volumes,
    networks,
  });
  if (inspectionIssues.length > 0) {
    report.issues.unshift(...inspectionIssues);
    report.ok = false;
  }
  return report;
}

export function assertOwnership(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
): OwnershipReport {
  const report = verifyOwnership(config, metadata);
  if (!report.ok) {
    throw new TestEnvError(
      `Test environment resources do not belong to ${config.composeProject}: ${report.issues.join('; ')}`,
    );
  }
  return report;
}
