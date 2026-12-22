import {
  assertMetadataMatchesConfig,
  createMetadata,
  deleteMetadata,
  deleteSecrets,
  ensureStateRoot,
  generateGeneration,
  generateSecrets,
  readMetadata,
  readSecrets,
  tryReadMetadata,
  writeMetadata,
  writeSecrets,
} from './metadata';
import {
  assertPortsUsable,
  findAvailablePorts,
  isDevelopmentPort,
  isPortAvailable,
  releasePortReservation,
} from './ports';
import {
  acquireLease,
  acquireLifecycleLock,
  clearStaleLease,
  getLeaseState,
  releaseLease,
  releaseLifecycleLock,
} from './locking';
import {
  assertSafeComposeProject,
  dockerAvailable,
  verifyOwnership,
} from './ownership';
import {
  composeDown,
  composeUp,
  getServiceStatus,
  verifyPublishedBindings,
  waitForHealthy,
  type ServiceStatus,
} from './compose';
import { postgresUrl, verifyPostgresReady } from './postgres';
import {
  assertGarageIdentity,
  smokeGarageObject,
  verifyGarageReady,
} from './garage';
import {
  inspectRunRecord,
  recoverStaleRunnerRun,
  runRecordPath,
  type RunRecordInspection,
} from './run-record';
import {
  TestEnvError,
  type LeaseHandle,
  type LeaseState,
  type SlotId,
  type TestEnvConfig,
  type TestEnvMetadata,
  type TestEnvSecrets,
} from './types';

type ServiceName = 'postgres' | 'garage';
const POSTGRES_SERVICE: ServiceName = 'postgres';
const GARAGE_SERVICE: ServiceName = 'garage';

export type EnvironmentClassification =
  | 'absent'
  | 'malformed'
  | 'foreign'
  | 'ready'
  | 'stopped'
  | 'degraded'
  | 'partial';

export interface EndpointSummary {
  postgres: string;
  garageS3: string;
  garageAdmin: string;
}

export interface StatusReport {
  slot: SlotId;
  classification: EnvironmentClassification;
  environmentId?: string;
  generation?: string;
  worktreeHash?: string;
  composeProject?: string;
  status?: string;
  endpoints?: EndpointSummary;
  lease: 'active' | 'stale' | 'none';
  services: Record<string, string>;
  ownershipIssues: string[];
  message?: string;
}

export interface DoctorReport {
  ok: boolean;
  slot: SlotId;
  classification: EnvironmentClassification;
  issues: string[];
  checks: string[];
}

export interface RunnerContext {
  metadata: TestEnvMetadata;
  secrets: TestEnvSecrets;
  templateUrl: string;
  leaseToken: string;
  /** Environment generation verified when the runner lease was acquired. */
  generation: string;
  release(): boolean;
}

export interface LifecycleDependencies {
  dockerAvailable?: () => boolean;
  verifyOwnership?: typeof verifyOwnership;
  getServiceStatus?: typeof getServiceStatus;
  verifyPublishedBindings?: typeof verifyPublishedBindings;
  verifyPostgresReady?: typeof verifyPostgresReady;
  verifyGarageReady?: typeof verifyGarageReady;
  assertGarageIdentity?: typeof assertGarageIdentity;
  isPortAvailable?: typeof isPortAvailable;
  recoverStaleRunnerRun?: typeof recoverStaleRunnerRun;
}

function resolveDependencies(
  overrides: LifecycleDependencies = {},
): Required<LifecycleDependencies> {
  return {
    dockerAvailable: overrides.dockerAvailable ?? dockerAvailable,
    verifyOwnership: overrides.verifyOwnership ?? verifyOwnership,
    getServiceStatus: overrides.getServiceStatus ?? getServiceStatus,
    verifyPublishedBindings:
      overrides.verifyPublishedBindings ?? verifyPublishedBindings,
    verifyPostgresReady: overrides.verifyPostgresReady ?? verifyPostgresReady,
    verifyGarageReady: overrides.verifyGarageReady ?? verifyGarageReady,
    assertGarageIdentity:
      overrides.assertGarageIdentity ?? assertGarageIdentity,
    isPortAvailable: overrides.isPortAvailable ?? isPortAvailable,
    recoverStaleRunnerRun:
      overrides.recoverStaleRunnerRun ?? recoverStaleRunnerRun,
  };
}

function leaseBlocker(lease: LeaseState): string | undefined {
  if (lease.status === 'active') {
    return `environment is leased by "${lease.lease.purpose}" (pid ${lease.lease.pid})`;
  }
  if (lease.status === 'stale') {
    return `environment has a stale lease from pid ${lease.lease.pid}; run doctor, then clear it explicitly`;
  }
  return undefined;
}

function orphanRunRecordError(
  config: TestEnvConfig,
  action: string,
  runner: RunRecordInspection,
): TestEnvError {
  const path = runRecordPath(config);
  if (runner.malformed) {
    return new TestEnvError(
      `Cannot ${action}: test environment ${config.slot} has no lease but the orphan run record at ${path} is malformed or belongs to another slot (${runner.error}). Refusing to change any resources because this state may belong to an ambiguous or foreign invocation. Files were left unchanged. Run status/doctor, verify no recorded or foreign process owns this slot, then repair or explicitly clear the run record and retry.`,
    );
  }
  const record = runner.record;
  if (record === null) {
    throw new TestEnvError(
      `Cannot ${action}: test environment ${config.slot} has no lease and no run record`,
    );
  }
  let childText = 'none';
  if (record.child !== null) {
    childText = `pid ${record.child.pid}, start time ${record.child.startTime || 'unknown'}, ${runner.childAlive ? 'alive' : 'not alive'}`;
  }
  const details = [
    `phase ${record.phase}`,
    `mode ${record.mode}`,
    record.databaseName ? `database "${record.databaseName}"` : 'no database',
    `recorded child ${childText}`,
    record.environmentGeneration
      ? `recorded environment generation "${record.environmentGeneration}"`
      : 'no recorded environment generation',
  ];
  const current = tryReadMetadata(config);
  if (current.metadata) {
    if (
      record.environmentGeneration !== undefined &&
      current.metadata.generation !== record.environmentGeneration
    ) {
      details.push(
        `current environment generation "${current.metadata.generation}" differs from the recorded generation`,
      );
    }
  } else if (current.error) {
    details.push('current environment metadata is unreadable');
  }
  return new TestEnvError(
    `Cannot ${action}: test environment ${config.slot} has no lease but an orphan run record exists at ${path} (${details.join(', ')}). Refusing to change any resources because this state may belong to a live, ambiguous or foreign invocation, and run records without a matching lease are not an idle safe environment. Up/down/reset do not auto-recover or clear it. Files were left unchanged. Run status/doctor, verify the recorded process identity and any invocation-marker descendants are gone, then use verified runner recovery or explicitly clear the run record and retry; never delete resources based only on PID, port, age or database name.`,
  );
}

function assertLeaseAllows(config: TestEnvConfig, action: string): void {
  const state = getLeaseState(config);
  if (state.status === 'none') {
    const runner = inspectRunRecord(config, 'none');
    if (runner.malformed || runner.record !== null) {
      throw orphanRunRecordError(config, action, runner);
    }
  }
  if (state.status === 'stale') {
    const runner = inspectRunRecord(config, 'stale');
    if (runner.malformed || runner.record !== null) {
      const path = runRecordPath(config);
      const record = runner.record;
      let childText = 'none';
      if (record !== null && record.child !== null) {
        childText = `pid ${record.child.pid}, start time ${record.child.startTime || 'unknown'}, ${runner.childAlive ? 'alive' : 'not alive'}`;
      }
      const recordText = runner.malformed
        ? `the run record is malformed (${runner.error})`
        : `a runner run record exists at phase ${record?.phase} (${record?.databaseName ?? 'no database'}, recorded child ${childText})`;
      throw new TestEnvError(
        `Cannot ${action}: test environment ${config.slot} has a stale lease from pid ${state.lease.pid} (start time ${state.lease.startTime || 'unknown'}, purpose "${state.lease.purpose}", acquired ${state.lease.acquiredAt}) and ${recordText} at ${path}. Refusing to auto-clear while runner state exists. Recover the stale runner run or verify the recorded process is gone and clear the stale lease and run record explicitly, then retry.`,
      );
    }
    if (clearStaleLease(config)) return;
  }
  const blocker = leaseBlocker(state);
  if (blocker) throw new TestEnvError(`Cannot ${action}: ${blocker}`);
}

function endpointSummary(metadata: TestEnvMetadata): EndpointSummary {
  return {
    postgres: `127.0.0.1:${metadata.ports.postgres}`,
    garageS3: `127.0.0.1:${metadata.ports.garageS3}`,
    garageAdmin: `127.0.0.1:${metadata.ports.garageAdmin}`,
  };
}

function assertMetadataPortsSafe(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
): void {
  const ports = [
    metadata.ports.postgres,
    metadata.ports.garageS3,
    metadata.ports.garageAdmin,
  ];
  if (new Set(ports).size !== ports.length) {
    throw new TestEnvError('Metadata ports are not distinct');
  }
  for (const port of ports) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new TestEnvError(
        `Metadata port ${String(port)} must be an integer between 1 and 65535`,
      );
    }
    if (port < config.portRange.start || port > config.portRange.end) {
      throw new TestEnvError(
        `Metadata port ${port} is outside ${config.portRange.start}-${config.portRange.end}`,
      );
    }
    if (isDevelopmentPort(config, port)) {
      throw new TestEnvError(
        `Metadata port ${port} conflicts with a development service`,
      );
    }
  }
}

function secretsMatch(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
): string | undefined {
  if (secrets.slot !== metadata.slot)
    return 'secrets slot does not match metadata';
  if (secrets.generation !== metadata.generation) {
    return 'secrets generation does not match metadata';
  }
  if (
    metadata.garageEnabled &&
    metadata.garageBucket !== secrets.garageBucket
  ) {
    return 'garage bucket identity does not match metadata';
  }
  return undefined;
}

async function assertDockerReady(
  availability: () => boolean = dockerAvailable,
): Promise<void> {
  if (!availability()) {
    throw new TestEnvError(
      'Docker is not available; start Docker Desktop and retry',
    );
  }
}

export async function upEnvironment(
  config: TestEnvConfig,
  options: { garage?: boolean } = {},
): Promise<{ metadata: TestEnvMetadata; changed: boolean }> {
  const lock = await acquireLifecycleLock(config);
  try {
    assertLeaseAllows(config, 'start the test environment');
    const existing = tryReadMetadata(config);
    if (existing.error) {
      throw new TestEnvError(
        `Refusing to start: metadata is malformed (${existing.error})`,
      );
    }
    if (!existing.metadata) return await createEnvironment(config, options);
    return await reuseEnvironment(config, existing.metadata, options);
  } finally {
    releaseLifecycleLock(lock);
  }
}

async function createEnvironment(
  config: TestEnvConfig,
  options: { garage?: boolean },
): Promise<{ metadata: TestEnvMetadata; changed: boolean }> {
  ensureStateRoot(config);
  assertSafeComposeProject(config.composeProject);
  await assertDockerReady();
  const generation = generateGeneration();
  const ports = await findAvailablePorts(config);
  const metadata = createMetadata(config, generation, ports);
  const secrets = generateSecrets(config, generation);
  let wroteSecrets = false;
  let wroteMetadata = false;
  try {
    await assertPortsUsable(config, ports);
    const preflightOwnership = verifyOwnership(config, metadata);
    if (!preflightOwnership.ok) {
      throw new TestEnvError(
        `Refusing to start: foreign resources exist for ${config.composeProject} (${preflightOwnership.issues.join('; ')})`,
      );
    }
    writeSecrets(config, secrets);
    wroteSecrets = true;
    writeMetadata(config, metadata);
    wroteMetadata = true;
  } catch (error) {
    if (wroteMetadata) deleteMetadata(config);
    if (wroteSecrets) deleteSecrets(config);
    try {
      releasePortReservation(config);
    } catch {
      // Preserve the original start failure over reservation cleanup errors.
    }
    throw error;
  }
  try {
    await composeUp(config, metadata, secrets, [POSTGRES_SERVICE]);
    await waitForHealthy(config, metadata, POSTGRES_SERVICE);
    assertBindings(config, metadata, POSTGRES_SERVICE);
    const { systemId } = await verifyPostgresReady(metadata, secrets, {
      config,
    });
    metadata.postgresSystemId = systemId;
    if (options.garage) await startGarage(config, metadata, secrets);
    metadata.status = 'ready';
    metadata.updatedAt = new Date().toISOString();
    writeMetadata(config, metadata);
    return { metadata, changed: true };
  } catch (error) {
    metadata.status = 'degraded';
    metadata.updatedAt = new Date().toISOString();
    try {
      writeMetadata(config, metadata);
    } catch {
      // Preserve the original failure; the registry may be unreadable.
    }
    throw error;
  }
}

function assertBindings(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  service: ServiceName,
): void {
  const result = verifyPublishedBindings(config, metadata, service);
  if (!result.ok) {
    throw new TestEnvError(
      `Refusing ${service}: container bindings or ownership labels are unsafe (${result.issues.join('; ')})`,
    );
  }
}

async function startGarage(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
): Promise<void> {
  if (!metadata.garageEnabled) {
    const current = await getServiceStatus(config, metadata, GARAGE_SERVICE);
    if (current.state !== 'running') {
      for (const port of [
        metadata.ports.garageS3,
        metadata.ports.garageAdmin,
      ]) {
        if (isDevelopmentPort(config, port) || !(await isPortAvailable(port))) {
          throw new TestEnvError(
            `Refusing to start Garage: port ${port} is unavailable or reserved`,
          );
        }
      }
    }
  }
  await composeUp(config, metadata, secrets, [GARAGE_SERVICE]);
  await waitForHealthy(config, metadata, GARAGE_SERVICE);
  assertBindings(config, metadata, GARAGE_SERVICE);
  const previousBucket = metadata.garageBucket;
  metadata.garageBucket = secrets.garageBucket;
  try {
    await verifyGarageReady(metadata, secrets);
    assertGarageIdentity(metadata, secrets);
  } catch (error) {
    metadata.garageBucket = previousBucket;
    throw error;
  }
  metadata.garageEnabled = true;
}

async function reuseEnvironment(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  options: { garage?: boolean },
): Promise<{ metadata: TestEnvMetadata; changed: boolean }> {
  assertMetadataMatchesConfig(config, metadata);
  assertMetadataPortsSafe(config, metadata);
  assertSafeComposeProject(metadata.composeProject);
  await assertDockerReady();
  const ownership = verifyOwnership(config, metadata);
  if (!ownership.ok) {
    throw new TestEnvError(
      `Refusing to start: ownership check failed (${ownership.issues.join('; ')})`,
    );
  }
  const secrets = readSecrets(config);
  if (!secrets)
    throw new TestEnvError('Refusing to start: secrets are missing');
  const mismatch = secretsMatch(metadata, secrets);
  if (mismatch) throw new TestEnvError(`Refusing to start: ${mismatch}`);
  let changed = metadata.status !== 'ready';
  const postgresStatus = await getServiceStatus(
    config,
    metadata,
    POSTGRES_SERVICE,
  );
  const garageStatus = await getServiceStatus(config, metadata, GARAGE_SERVICE);
  if (
    postgresStatus.state !== 'running' &&
    !(await isPortAvailable(metadata.ports.postgres))
  ) {
    throw new TestEnvError(
      `Refusing to start: port ${metadata.ports.postgres} is already in use`,
    );
  }
  if (options.garage && garageStatus.state !== 'running') {
    for (const port of [metadata.ports.garageS3, metadata.ports.garageAdmin]) {
      if (!(await isPortAvailable(port))) {
        throw new TestEnvError(
          `Refusing to start: Garage port ${port} is already in use`,
        );
      }
    }
  }
  if (
    postgresStatus.state !== 'running' ||
    postgresStatus.health !== 'healthy'
  ) {
    changed = true;
  }
  await composeUp(config, metadata, secrets, [POSTGRES_SERVICE]);
  await waitForHealthy(config, metadata, POSTGRES_SERVICE);
  assertBindings(config, metadata, POSTGRES_SERVICE);
  const ready = await verifyPostgresReady(metadata, secrets, {
    expectedSystemId: metadata.postgresSystemId,
    config,
  });
  if (metadata.postgresSystemId !== ready.systemId) {
    metadata.postgresSystemId = ready.systemId;
    changed = true;
  }
  if (options.garage) {
    const garageBefore = metadata.garageEnabled ? garageStatus : undefined;
    const garageWasHealthy =
      garageBefore?.state === 'running' && garageBefore.health === 'healthy';
    await startGarage(config, metadata, secrets);
    if (!garageWasHealthy) changed = true;
  } else {
    if (garageStatus.state === 'running') {
      const wasEnabled = metadata.garageEnabled;
      if (!wasEnabled) metadata.garageBucket = secrets.garageBucket;
      assertBindings(config, metadata, GARAGE_SERVICE);
      await verifyGarageReady(metadata, secrets);
      assertGarageIdentity(metadata, secrets);
      if (!wasEnabled) {
        metadata.garageEnabled = true;
        changed = true;
      }
    } else if (metadata.garageEnabled) {
      metadata.garageEnabled = false;
      metadata.garageBucket = undefined;
      changed = true;
    }
  }
  if (metadata.status !== 'ready') {
    metadata.status = 'ready';
    changed = true;
  }
  if (changed) {
    metadata.updatedAt = new Date().toISOString();
    writeMetadata(config, metadata);
  }
  return { metadata, changed };
}

function leaseSummary(config: TestEnvConfig): {
  lease: StatusReport['lease'];
  issue?: string;
} {
  try {
    const state = getLeaseState(config);
    return { lease: state.status };
  } catch (error) {
    return {
      lease: 'none',
      issue: `lease state is unreadable: ${errorMessage(error)}`,
    };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function serviceSummary(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  deps: Required<LifecycleDependencies>,
  issues: string[],
): Promise<Record<string, string>> {
  const services: Record<string, string> = {};
  const names: readonly ServiceName[] = [POSTGRES_SERVICE, GARAGE_SERVICE];
  for (const name of names) {
    let status: ServiceStatus;
    try {
      status = await deps.getServiceStatus(config, metadata, name);
    } catch (error) {
      if (name === POSTGRES_SERVICE || metadata.garageEnabled) {
        services[name] = `unknown (${errorMessage(error)})`;
      } else {
        issues.push(`${name}: ${errorMessage(error)}`);
      }
      continue;
    }
    if (
      name === GARAGE_SERVICE &&
      !metadata.garageEnabled &&
      status.state === 'absent'
    ) {
      continue;
    }
    services[name] = status.health
      ? `${status.state}/${status.health}`
      : status.state;
    if (status.state === 'running') {
      try {
        const bindings = deps.verifyPublishedBindings(config, metadata, name);
        if (!bindings.ok) issues.push(...bindings.issues);
      } catch (error) {
        issues.push(`${name}: ${errorMessage(error)}`);
      }
    }
  }
  return services;
}

export async function statusEnvironment(
  config: TestEnvConfig,
  overrides: LifecycleDependencies = {},
): Promise<StatusReport> {
  const deps = resolveDependencies(overrides);
  const report: StatusReport = {
    slot: config.slot,
    classification: 'absent',
    lease: 'none',
    services: {},
    ownershipIssues: [],
  };
  const lease = leaseSummary(config);
  report.lease = lease.lease;
  const runner = inspectRunRecord(config, lease.lease);
  const existing = tryReadMetadata(config);
  if (existing.error) {
    report.classification = 'malformed';
    report.message = existing.error;
    if (lease.issue) report.ownershipIssues.push(lease.issue);
    report.ownershipIssues.push(...runner.issues);
    return report;
  }
  const metadata = existing.metadata;
  if (!metadata) {
    report.message = 'no environment metadata for this slot';
    if (lease.issue) report.ownershipIssues.push(lease.issue);
    report.ownershipIssues.push(...runner.issues);
    return report;
  }
  report.environmentId = metadata.environmentId;
  report.generation = metadata.generation;
  try {
    assertMetadataPortsSafe(config, metadata);
  } catch (error) {
    report.ownershipIssues.push(errorMessage(error));
  }
  report.worktreeHash = metadata.worktreeHash;
  report.composeProject = metadata.composeProject;
  report.status = metadata.status;
  report.endpoints = endpointSummary(metadata);
  try {
    assertMetadataMatchesConfig(config, metadata);
  } catch (error) {
    report.classification = 'foreign';
    report.message = errorMessage(error);
    if (lease.issue) report.ownershipIssues.push(lease.issue);
    report.ownershipIssues.push(...runner.issues);
    return report;
  }
  if (lease.issue) report.ownershipIssues.push(lease.issue);
  report.ownershipIssues.push(...runner.issues);
  if (deps.dockerAvailable()) {
    try {
      const ownership = deps.verifyOwnership(config, metadata);
      report.ownershipIssues.push(...ownership.issues);
    } catch (error) {
      report.ownershipIssues.push(errorMessage(error));
    }
    report.services = await serviceSummary(
      config,
      metadata,
      deps,
      report.ownershipIssues,
    );
  } else {
    report.ownershipIssues.push(
      'Docker is not available; ownership not checked',
    );
  }
  if (metadata.status === 'stopped') report.classification = 'stopped';
  else if (metadata.status === 'degraded') report.classification = 'degraded';
  else if (metadata.status === 'starting') report.classification = 'partial';
  else {
    const servicesHealthy = Object.values(report.services).every(
      (state) => state === 'running/healthy' || state === 'running',
    );
    report.classification =
      servicesHealthy && report.ownershipIssues.length === 0
        ? 'ready'
        : 'partial';
  }
  return report;
}

export async function doctorEnvironment(
  config: TestEnvConfig,
  overrides: LifecycleDependencies = {},
): Promise<DoctorReport> {
  const deps = resolveDependencies(overrides);
  const report: DoctorReport = {
    ok: false,
    slot: config.slot,
    classification: 'absent',
    issues: [],
    checks: [],
  };
  const lease = leaseSummary(config);
  const runner = inspectRunRecord(config, lease.lease);
  if (lease.issue) report.issues.push(lease.issue);
  if (lease.lease === 'active') {
    report.issues.push('an active lease exists; mutating commands will refuse');
  } else if (lease.lease === 'stale') {
    if (runner.malformed || runner.record !== null) {
      report.issues.push(
        'a stale lease exists with a runner run record; mutating commands refuse until runner recovery or verified explicit cleanup',
      );
    } else {
      report.issues.push(
        'a stale lease exists; a mutating command will clear it after verifying the owner is gone',
      );
    }
  } else {
    report.issues.push(...runner.issues);
    report.checks.push('lease: none');
  }
  if (lease.lease !== 'none') report.issues.push(...runner.issues);
  const existing = tryReadMetadata(config);
  if (existing.error) {
    report.classification = 'malformed';
    report.issues.push(`metadata is malformed: ${existing.error}`);
    return report;
  }
  const metadata = existing.metadata;
  if (!metadata) {
    report.issues.push(
      `environment is absent; run \`bun run test:env:up ${config.slot}\` to initialize it`,
    );
    return report;
  }
  try {
    assertMetadataMatchesConfig(config, metadata);
    report.checks.push('metadata: matches this worktree and slot');
  } catch (error) {
    report.classification = 'foreign';
    report.issues.push(errorMessage(error));
    return report;
  }
  try {
    assertSafeComposeProject(metadata.composeProject);
    report.checks.push(`compose project: ${metadata.composeProject}`);
  } catch (error) {
    report.issues.push(errorMessage(error));
  }
  if (metadata.status === 'stopped') {
    report.issues.push(
      `environment is stopped; run \`up ${config.slot}\` before using it`,
    );
  } else if (metadata.status === 'degraded') {
    report.issues.push(
      'environment is degraded; inspect services before retrying',
    );
  }
  let portsSafe = true;
  try {
    assertMetadataPortsSafe(config, metadata);
    report.checks.push('ports: slot range and development denylist verified');
  } catch (error) {
    portsSafe = false;
    report.issues.push(errorMessage(error));
  }
  if (!portsSafe) {
    report.classification =
      metadata.status === 'stopped'
        ? 'stopped'
        : metadata.status === 'degraded'
          ? 'degraded'
          : 'partial';
    report.ok = false;
    return report;
  }
  if (!deps.dockerAvailable()) {
    report.issues.push('Docker is not available');
    report.classification =
      metadata.status === 'stopped'
        ? 'stopped'
        : metadata.status === 'degraded'
          ? 'degraded'
          : 'partial';
    return report;
  }
  try {
    const ownership = deps.verifyOwnership(config, metadata);
    report.issues.push(...ownership.issues);
    if (ownership.ok)
      report.checks.push('ownership: labels and resources match');
  } catch (error) {
    report.issues.push(errorMessage(error));
  }

  const statuses: Partial<Record<ServiceName, ServiceStatus>> = {};
  for (const service of [POSTGRES_SERVICE, GARAGE_SERVICE] as const) {
    try {
      statuses[service] = await deps.getServiceStatus(
        config,
        metadata,
        service,
      );
    } catch (error) {
      report.issues.push(`${service}: ${errorMessage(error)}`);
    }
  }
  const verifyBindings = (service: ServiceName): void => {
    try {
      const bindings = deps.verifyPublishedBindings(config, metadata, service);
      report.issues.push(...bindings.issues);
      if (bindings.ok)
        report.checks.push(`${service}: loopback bindings verified`);
    } catch (error) {
      report.issues.push(`${service}: ${errorMessage(error)}`);
    }
  };
  const postgresStatus = statuses[POSTGRES_SERVICE];
  if (postgresStatus) {
    if (
      postgresStatus.state !== 'running' ||
      postgresStatus.health !== 'healthy'
    ) {
      report.issues.push(
        `${POSTGRES_SERVICE}: state ${postgresStatus.state}, health ${postgresStatus.health ?? 'none'}`,
      );
    } else {
      report.checks.push(`${POSTGRES_SERVICE}: running and healthy`);
    }
    verifyBindings(POSTGRES_SERVICE);
  }
  const garageStatus = statuses[GARAGE_SERVICE];
  const garageRunning = garageStatus?.state === 'running';
  if (
    garageStatus &&
    (metadata.garageEnabled || garageStatus.state !== 'absent')
  ) {
    if (metadata.garageEnabled) {
      if (
        garageStatus.state !== 'running' ||
        garageStatus.health !== 'healthy'
      ) {
        report.issues.push(
          `${GARAGE_SERVICE}: state ${garageStatus.state}, health ${garageStatus.health ?? 'none'}`,
        );
      } else {
        report.checks.push(`${GARAGE_SERVICE}: running and healthy`);
      }
    } else if (garageRunning) {
      if (garageStatus.health !== 'healthy') {
        report.issues.push(
          `${GARAGE_SERVICE}: state ${garageStatus.state}, health ${garageStatus.health ?? 'none'}`,
        );
      } else {
        report.checks.push(
          `${GARAGE_SERVICE}: running while metadata disables Garage`,
        );
      }
    } else {
      report.issues.push(
        `${GARAGE_SERVICE}: state ${garageStatus.state} while metadata disables Garage`,
      );
    }
    verifyBindings(GARAGE_SERVICE);
  }
  const running: Record<ServiceName, boolean> = {
    postgres: postgresStatus?.state === 'running',
    garage: garageRunning,
  };
  if (
    !running[POSTGRES_SERVICE] &&
    !(await deps.isPortAvailable(metadata.ports.postgres))
  ) {
    report.issues.push(
      `port ${metadata.ports.postgres} is occupied while postgres is down`,
    );
  }
  if (
    metadata.garageEnabled &&
    !running[GARAGE_SERVICE] &&
    (!(await deps.isPortAvailable(metadata.ports.garageS3)) ||
      !(await deps.isPortAvailable(metadata.ports.garageAdmin)))
  ) {
    report.issues.push('a Garage port is occupied while Garage is down');
  }

  let secrets: TestEnvSecrets | null = null;
  try {
    secrets = readSecrets(config);
  } catch {
    report.issues.push('secrets are malformed or unreadable');
  }
  if (!secrets) {
    report.issues.push('secrets are missing');
  } else {
    const mismatch = secretsMatch(metadata, secrets);
    if (mismatch) report.issues.push(mismatch);
    else report.checks.push('secrets: generation and slot match');
  }

  if (running[POSTGRES_SERVICE] && secrets) {
    try {
      const identity = await deps.verifyPostgresReady(metadata, secrets, {
        expectedSystemId: metadata.postgresSystemId,
        config,
      });
      report.checks.push(`postgres: identity ${identity.systemId}`);
    } catch (error) {
      report.issues.push(`postgres: ${errorMessage(error)}`);
    }
  }
  if (metadata.garageEnabled && running[GARAGE_SERVICE] && secrets) {
    try {
      await deps.verifyGarageReady(metadata, secrets);
      deps.assertGarageIdentity(metadata, secrets);
      report.checks.push('garage: ready and bucket identity verified');
    } catch (error) {
      report.issues.push(`garage: ${errorMessage(error)}`);
    }
  }

  report.classification =
    metadata.status === 'stopped'
      ? 'stopped'
      : metadata.status === 'degraded'
        ? 'degraded'
        : metadata.status === 'starting'
          ? 'partial'
          : report.issues.length === 0
            ? 'ready'
            : 'partial';
  report.ok = report.classification === 'ready' && report.issues.length === 0;
  return report;
}

export async function downEnvironment(
  config: TestEnvConfig,
): Promise<{ changed: boolean }> {
  const lock = await acquireLifecycleLock(config);
  try {
    assertLeaseAllows(config, 'stop the test environment');
    const metadata = readMetadata(config);
    if (!metadata) return { changed: false };
    assertMetadataMatchesConfig(config, metadata);
    assertMetadataPortsSafe(config, metadata);
    assertSafeComposeProject(metadata.composeProject);
    const secrets = readSecrets(config);
    if (!secrets)
      throw new TestEnvError('Refusing to stop: secrets are missing');
    const mismatch = secretsMatch(metadata, secrets);
    if (mismatch) throw new TestEnvError(`Refusing to stop: ${mismatch}`);
    await assertDockerReady();
    const ownership = verifyOwnership(config, metadata);
    if (!ownership.ok) {
      throw new TestEnvError(
        `Refusing to stop: ownership check failed (${ownership.issues.join('; ')})`,
      );
    }
    const postgres = await getServiceStatus(config, metadata, POSTGRES_SERVICE);
    const garage = await getServiceStatus(config, metadata, GARAGE_SERVICE);
    const present = postgres.state !== 'absent' || garage.state !== 'absent';
    if (
      metadata.status === 'stopped' &&
      !present &&
      ownership.networks.length === 0
    ) {
      return { changed: false };
    }
    await composeDown(config, metadata, secrets, { removeVolumes: false });
    metadata.status = 'stopped';
    metadata.garageEnabled = false;
    metadata.updatedAt = new Date().toISOString();
    writeMetadata(config, metadata);
    return { changed: true };
  } finally {
    releaseLifecycleLock(lock);
  }
}

export async function resetEnvironment(
  config: TestEnvConfig,
  options: { confirm: boolean },
): Promise<{ changed: boolean }> {
  if (!options.confirm) {
    throw new TestEnvError('reset requires --confirm', 2);
  }
  const lock = await acquireLifecycleLock(config);
  try {
    assertLeaseAllows(config, 'reset the test environment');
    const metadata = readMetadata(config);
    if (!metadata) {
      return { changed: releasePortReservation(config) };
    }
    assertMetadataMatchesConfig(config, metadata);
    assertMetadataPortsSafe(config, metadata);
    assertSafeComposeProject(metadata.composeProject);
    const secrets = readSecrets(config);
    if (!secrets)
      throw new TestEnvError('Refusing to reset: secrets are missing');
    const mismatch = secretsMatch(metadata, secrets);
    if (mismatch) throw new TestEnvError(`Refusing to reset: ${mismatch}`);
    await assertDockerReady();
    const ownership = verifyOwnership(config, metadata);
    if (!ownership.ok) {
      throw new TestEnvError(
        `Refusing to reset: ownership check failed (${ownership.issues.join('; ')})`,
      );
    }
    await composeDown(config, metadata, secrets, { removeVolumes: true });
    const remaining = verifyOwnership(config, metadata);
    const leftovers =
      remaining.containers.length +
      remaining.volumes.length +
      remaining.networks.length;
    if (!remaining.ok || leftovers > 0) {
      throw new TestEnvError(
        `Reset incomplete: owned resources remain (${remaining.issues.join('; ') || `${leftovers} resource(s)`})`,
      );
    }
    releasePortReservation(config);
    deleteMetadata(config);
    deleteSecrets(config);
    return { changed: true };
  } finally {
    releaseLifecycleLock(lock);
  }
}

export async function smokeStorage(
  config: TestEnvConfig,
): Promise<{ key: string }> {
  const lock = await acquireLifecycleLock(config);
  try {
    assertLeaseAllows(config, 'run a storage smoke test');
    const metadata = readMetadata(config);
    if (!metadata) throw new TestEnvError('No test environment is initialized');
    assertMetadataMatchesConfig(config, metadata);
    assertMetadataPortsSafe(config, metadata);
    assertSafeComposeProject(metadata.composeProject);
    await assertDockerReady();
    const ownership = verifyOwnership(config, metadata);
    if (!ownership.ok) {
      throw new TestEnvError(
        `Refusing storage smoke: ownership check failed (${ownership.issues.join('; ')})`,
      );
    }
    if (metadata.status !== 'ready') {
      throw new TestEnvError(
        `Refusing storage smoke: environment status is ${metadata.status}`,
      );
    }
    const secrets = readSecrets(config);
    if (!secrets)
      throw new TestEnvError('Refusing storage smoke: secrets missing');
    const mismatch = secretsMatch(metadata, secrets);
    if (mismatch) throw new TestEnvError(`Refusing storage smoke: ${mismatch}`);
    if (!metadata.garageEnabled) {
      await startGarage(config, metadata, secrets);
      metadata.updatedAt = new Date().toISOString();
      writeMetadata(config, metadata);
    }
    await verifyGarageReady(metadata, secrets);
    assertGarageIdentity(metadata, secrets);
    return await smokeGarageObject(metadata, secrets);
  } finally {
    releaseLifecycleLock(lock);
  }
}

export async function acquireRunnerContext(
  config: TestEnvConfig,
  overrides: LifecycleDependencies = {},
): Promise<RunnerContext> {
  const deps = resolveDependencies(overrides);
  const lifecycleLock = await acquireLifecycleLock(config);
  let lease: LeaseHandle | undefined;
  try {
    const metadata = readMetadata(config);
    if (!metadata) throw new TestEnvError('No test environment is initialized');
    assertMetadataMatchesConfig(config, metadata);
    assertMetadataPortsSafe(config, metadata);
    if (metadata.status !== 'ready') {
      throw new TestEnvError(
        `Test environment is not ready (status ${metadata.status})`,
      );
    }
    await assertDockerReady(deps.dockerAvailable);
    const ownership = deps.verifyOwnership(config, metadata);
    if (!ownership.ok) {
      throw new TestEnvError(
        `Refusing runner context: ownership check failed (${ownership.issues.join('; ')})`,
      );
    }
    const bindings = deps.verifyPublishedBindings(
      config,
      metadata,
      POSTGRES_SERVICE,
    );
    if (!bindings.ok) {
      throw new TestEnvError(
        `Refusing runner context: unsafe postgres bindings (${bindings.issues.join('; ')})`,
      );
    }
    const secrets = readSecrets(config);
    if (!secrets)
      throw new TestEnvError('Test environment secrets are missing');
    const mismatch = secretsMatch(metadata, secrets);
    if (mismatch) throw new TestEnvError(mismatch);
    const identity = await deps.verifyPostgresReady(metadata, secrets, {
      expectedSystemId: metadata.postgresSystemId,
      config,
    });
    if (
      metadata.postgresSystemId &&
      metadata.postgresSystemId !== identity.systemId
    ) {
      throw new TestEnvError(
        'PostgreSQL identity changed since initialization',
      );
    }
    const templateUrl = postgresUrl(
      metadata,
      secrets,
      secrets.postgresDatabase,
      config,
    );
    await deps.recoverStaleRunnerRun(config, templateUrl, {
      environmentGeneration: metadata.generation,
    });
    const acquiredLease = await acquireLease(config, 'test-runner');
    lease = acquiredLease;
    const current = readMetadata(config);
    if (
      !current ||
      current.generation !== metadata.generation ||
      current.environmentId !== metadata.environmentId ||
      current.postgresSystemId !== metadata.postgresSystemId ||
      current.ports.postgres !== metadata.ports.postgres ||
      current.ports.garageS3 !== metadata.ports.garageS3 ||
      current.ports.garageAdmin !== metadata.ports.garageAdmin
    ) {
      throw new TestEnvError(
        'Test environment changed while acquiring the runner lease; retry',
      );
    }
    assertMetadataMatchesConfig(config, current);
    assertMetadataPortsSafe(config, current);
    if (current.status !== 'ready') {
      throw new TestEnvError(
        `Test environment is not ready (status ${current.status})`,
      );
    }
    const currentSecrets = readSecrets(config);
    if (!currentSecrets) {
      throw new TestEnvError('Test environment secrets are missing');
    }
    const currentMismatch = secretsMatch(current, currentSecrets);
    if (currentMismatch) throw new TestEnvError(currentMismatch);
    const currentTemplateUrl = postgresUrl(
      current,
      currentSecrets,
      currentSecrets.postgresDatabase,
      config,
    );
    let released = false;
    const release = (): boolean => {
      if (released) return true;
      const ok = releaseLease(acquiredLease);
      if (ok) released = true;
      return ok;
    };
    return {
      metadata: current,
      secrets: currentSecrets,
      templateUrl: currentTemplateUrl,
      leaseToken: acquiredLease.token,
      generation: current.generation,
      release,
    };
  } catch (error) {
    if (lease) releaseLease(lease);
    throw error;
  } finally {
    releaseLifecycleLock(lifecycleLock);
  }
}
