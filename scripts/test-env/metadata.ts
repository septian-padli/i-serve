import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { TEST_ENV_SCHEMA_VERSION, TEST_ENV_SLOTS, TestEnvError } from './types';
import type {
  SlotId,
  TestEnvConfig,
  TestEnvMetadata,
  TestEnvPorts,
  TestEnvSecrets,
} from './types';

const STATUSES = ['starting', 'ready', 'stopped', 'degraded'] as const;
const PRIVATE_DIR_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;
const DEFAULT_DATABASE = 'iserve_testenv';
const DOCKER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const METADATA_KEYS = [
  'schemaVersion',
  'slot',
  'environmentId',
  'generation',
  'worktreePath',
  'worktreeHash',
  'composeProject',
  'composeFile',
  'status',
  'ports',
  'volumes',
  'network',
  'garageEnabled',
  'postgresSystemId',
  'garageBucket',
  'createdAt',
  'updatedAt',
] as const;
const SECRET_KEYS = [
  'schemaVersion',
  'slot',
  'generation',
  'postgresUser',
  'postgresPassword',
  'postgresDatabase',
  'garageRpcSecret',
  'garageAdminToken',
  's3AccessKeyId',
  's3SecretAccessKey',
  'garageBucket',
] as const;

function requireSupportedSlot(slot: SlotId): SlotId {
  const match = TEST_ENV_SLOTS.find((candidate) => candidate === slot);
  if (!match) {
    throw new TestEnvError(
      `Unsupported test environment slot "${slot}". Expected one of: ${TEST_ENV_SLOTS.join(', ')}`,
    );
  }
  return match;
}

function slotStateDirectory(config: TestEnvConfig): string {
  const slot = requireSupportedSlot(config.slot);
  return slot === 't1'
    ? config.stateRoot
    : join(config.stateRoot, 'slots', slot);
}

export function metadataPath(config: TestEnvConfig): string {
  return join(slotStateDirectory(config), 'metadata.json');
}

export function credentialsPath(config: TestEnvConfig): string {
  return join(slotStateDirectory(config), 'secrets.json');
}

export function leasePath(config: TestEnvConfig): string {
  const slot = requireSupportedSlot(config.slot);
  return join(config.stateRoot, 'leases', `${slot}.json`);
}

export function lifecycleLockPath(config: TestEnvConfig): string {
  const slot = requireSupportedSlot(config.slot);
  return join(config.stateRoot, 'locks', `${slot}.lock`);
}

export function lifecycleLockGuardPath(config: TestEnvConfig): string {
  const slot = requireSupportedSlot(config.slot);
  return join(config.stateRoot, 'locks', `${slot}.guard`);
}

export function leaseGuardPath(config: TestEnvConfig): string {
  const slot = requireSupportedSlot(config.slot);
  return join(config.stateRoot, 'leases', `${slot}.guard`);
}

export function ensureStateRoot(config: TestEnvConfig): void {
  mkdirSync(config.stateRoot, { recursive: true, mode: PRIVATE_DIR_MODE });
  chmodSync(config.stateRoot, PRIVATE_DIR_MODE);
  const slotsDirectory = join(config.stateRoot, 'slots');
  if (existsSync(slotsDirectory)) chmodSync(slotsDirectory, PRIVATE_DIR_MODE);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(source: string, message: string): never {
  throw new TestEnvError(`Invalid ${source}: ${message}`);
}

function requireString(
  record: Record<string, unknown>,
  key: string,
  source: string,
  options: { allowEmpty?: boolean } = {},
): string {
  const value = record[key];
  if (typeof value !== 'string') fail(source, `${key} must be a string`);
  if (!options.allowEmpty && value.trim() === '') {
    fail(source, `${key} must not be empty`);
  }
  return value;
}

function requirePort(
  record: Record<string, unknown>,
  key: string,
  source: string,
): number {
  const value = record[key];
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 65535
  ) {
    fail(source, `${key} must be an integer port between 1 and 65535`);
  }
  return value;
}

function requireDockerName(value: string, key: string, source: string): string {
  if (!DOCKER_NAME.test(value)) {
    fail(source, `${key} must be a safe Docker resource name, got "${value}"`);
  }
  return value;
}

function requireSlot(record: Record<string, unknown>, source: string): SlotId {
  const match = TEST_ENV_SLOTS.find((candidate) => candidate === record.slot);
  if (!match) fail(source, `slot must be one of: ${TEST_ENV_SLOTS.join(', ')}`);
  return match;
}

function requireConfigSlot(
  config: TestEnvConfig,
  slot: SlotId,
  source: string,
): void {
  if (slot !== config.slot) {
    fail(
      source,
      `slot ${slot} does not match selected slot ${config.slot}; refusing to touch foreign slot state`,
    );
  }
}

function requireSchemaVersion(
  record: Record<string, unknown>,
  source: string,
): void {
  if (record.schemaVersion !== TEST_ENV_SCHEMA_VERSION) {
    fail(source, `schemaVersion must be ${TEST_ENV_SCHEMA_VERSION}`);
  }
}

function requireTimestamp(
  record: Record<string, unknown>,
  key: string,
  source: string,
): string {
  const value = requireString(record, key, source);
  if (Number.isNaN(Date.parse(value))) {
    fail(source, `${key} must be an ISO timestamp`);
  }
  return value;
}

function rejectUnknownKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  source: string,
): void {
  const unknown = Object.keys(record).filter((key) => !allowed.includes(key));
  if (unknown.length > 0)
    fail(source, `unexpected keys: ${unknown.join(', ')}`);
}

export function validateMetadata(value: unknown): TestEnvMetadata {
  const source = 'test environment metadata';
  if (!isRecord(value)) fail(source, 'expected an object');
  rejectUnknownKeys(value, METADATA_KEYS, source);
  requireSchemaVersion(value, source);
  const slot = requireSlot(value, source);
  const ports = value.ports;
  if (!isRecord(ports)) fail(source, 'ports must be an object');
  rejectUnknownKeys(
    ports,
    ['postgres', 'garageS3', 'garageAdmin'],
    `${source} ports`,
  );
  const volumes = value.volumes;
  if (!isRecord(volumes)) fail(source, 'volumes must be an object');
  rejectUnknownKeys(
    volumes,
    ['postgres', 'garageMeta', 'garageData'],
    `${source} volumes`,
  );
  const status = value.status;
  if (
    typeof status !== 'string' ||
    !(STATUSES as readonly string[]).includes(status)
  ) {
    fail(source, `status must be one of: ${STATUSES.join(', ')}`);
  }
  const garageEnabled = value.garageEnabled;
  if (typeof garageEnabled !== 'boolean') {
    fail(source, 'garageEnabled must be a boolean');
  }

  const metadata: TestEnvMetadata = {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot,
    environmentId: requireString(value, 'environmentId', source),
    generation: requireString(value, 'generation', source),
    worktreePath: requireString(value, 'worktreePath', source),
    worktreeHash: requireString(value, 'worktreeHash', source),
    composeProject: requireDockerName(
      requireString(value, 'composeProject', source),
      'composeProject',
      source,
    ),
    composeFile: 'compose.test-env.yaml',
    status: status as TestEnvMetadata['status'],
    ports: {
      postgres: requirePort(ports, 'postgres', `${source} ports`),
      garageS3: requirePort(ports, 'garageS3', `${source} ports`),
      garageAdmin: requirePort(ports, 'garageAdmin', `${source} ports`),
    },
    volumes: {
      postgres: requireDockerName(
        requireString(volumes, 'postgres', `${source} volumes`),
        'postgres',
        `${source} volumes`,
      ),
      garageMeta: requireDockerName(
        requireString(volumes, 'garageMeta', `${source} volumes`),
        'garageMeta',
        `${source} volumes`,
      ),
      garageData: requireDockerName(
        requireString(volumes, 'garageData', `${source} volumes`),
        'garageData',
        `${source} volumes`,
      ),
    },
    network: requireDockerName(
      requireString(value, 'network', source),
      'network',
      source,
    ),
    garageEnabled,
    createdAt: requireTimestamp(value, 'createdAt', source),
    updatedAt: requireTimestamp(value, 'updatedAt', source),
  };

  if (value.composeFile !== metadata.composeFile) {
    fail(source, `composeFile must be "${metadata.composeFile}"`);
  }
  if (value.postgresSystemId !== undefined) {
    metadata.postgresSystemId = requireString(
      value,
      'postgresSystemId',
      source,
    );
  }
  if (value.garageBucket !== undefined) {
    metadata.garageBucket = requireString(value, 'garageBucket', source);
  }
  return metadata;
}

export function validateSecrets(value: unknown): TestEnvSecrets {
  const source = 'test environment secrets';
  if (!isRecord(value)) fail(source, 'expected an object');
  rejectUnknownKeys(value, SECRET_KEYS, source);
  requireSchemaVersion(value, source);
  const slot = requireSlot(value, source);

  return {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot,
    generation: requireString(value, 'generation', source),
    postgresUser: requireString(value, 'postgresUser', source),
    postgresPassword: requireString(value, 'postgresPassword', source),
    postgresDatabase: requireString(value, 'postgresDatabase', source),
    garageRpcSecret: requireString(value, 'garageRpcSecret', source),
    garageAdminToken: requireString(value, 'garageAdminToken', source),
    s3AccessKeyId: requireString(value, 's3AccessKeyId', source),
    s3SecretAccessKey: requireString(value, 's3SecretAccessKey', source),
    garageBucket: requireString(value, 'garageBucket', source),
  };
}

function atomicWrite(path: string, content: string): void {
  const directory = dirname(path);
  mkdirSync(directory, { recursive: true, mode: PRIVATE_DIR_MODE });
  chmodSync(directory, PRIVATE_DIR_MODE);
  const temp = `${path}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temp, content, { mode: PRIVATE_FILE_MODE });
    chmodSync(temp, PRIVATE_FILE_MODE);
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

function readJson(path: string): unknown {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new TestEnvError(
      `Cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new TestEnvError(`Malformed JSON in ${path}`);
  }
}

export function readMetadata(config: TestEnvConfig): TestEnvMetadata | null {
  const path = metadataPath(config);
  if (!existsSync(path)) return null;
  const metadata = validateMetadata(readJson(path));
  requireConfigSlot(config, metadata.slot, 'test environment metadata');
  return metadata;
}

export function tryReadMetadata(config: TestEnvConfig): {
  metadata?: TestEnvMetadata;
  error?: string;
} {
  try {
    const metadata = readMetadata(config);
    return metadata === null ? {} : { metadata };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export function writeMetadata(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
): void {
  const validated = validateMetadata(metadata);
  requireConfigSlot(config, validated.slot, 'test environment metadata');
  ensureStateRoot(config);
  atomicWrite(metadataPath(config), `${JSON.stringify(validated, null, 2)}\n`);
}

export function deleteMetadata(config: TestEnvConfig): void {
  rmSync(metadataPath(config), { force: true });
}

export function readSecrets(config: TestEnvConfig): TestEnvSecrets | null {
  const path = credentialsPath(config);
  if (!existsSync(path)) return null;
  const secrets = validateSecrets(readJson(path));
  requireConfigSlot(config, secrets.slot, 'test environment secrets');
  return secrets;
}

export function writeSecrets(
  config: TestEnvConfig,
  secrets: TestEnvSecrets,
): void {
  const validated = validateSecrets(secrets);
  requireConfigSlot(config, validated.slot, 'test environment secrets');
  ensureStateRoot(config);
  atomicWrite(
    credentialsPath(config),
    `${JSON.stringify(validated, null, 2)}\n`,
  );
}

export function deleteSecrets(config: TestEnvConfig): void {
  rmSync(credentialsPath(config), { force: true });
}

export function generateGeneration(): string {
  return randomBytes(4).toString('hex');
}

export function generateSecrets(
  config: TestEnvConfig,
  generation: string,
): TestEnvSecrets {
  const gen8 = generation.slice(0, 8);
  return {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    generation,
    postgresUser: `iserve_testenv_${config.slot}_${gen8}`,
    postgresPassword: randomBytes(24).toString('hex'),
    postgresDatabase: `${DEFAULT_DATABASE}_${config.slot}_test`,
    garageRpcSecret: randomBytes(32).toString('hex'),
    garageAdminToken: randomBytes(32).toString('hex'),
    s3AccessKeyId: `iserve-${config.slot}-${randomBytes(8).toString('hex')}`,
    s3SecretAccessKey: randomBytes(32).toString('hex'),
    garageBucket: `iserve-testenv-${config.slot}-${config.worktreeHash.slice(0, 8)}-${gen8}-assets`,
  };
}

export function createMetadata(
  config: TestEnvConfig,
  generation: string,
  ports: TestEnvPorts,
): TestEnvMetadata {
  const gen8 = generation.slice(0, 8);
  const now = new Date().toISOString();
  return {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    environmentId: `${config.composeProject}-${gen8}`,
    generation,
    worktreePath: config.rootDir,
    worktreeHash: config.worktreeHash,
    composeProject: config.composeProject,
    composeFile: 'compose.test-env.yaml',
    status: 'starting',
    ports: { ...ports },
    volumes: {
      postgres: `${config.composeProject}-pgdata-${gen8}`,
      garageMeta: `${config.composeProject}-garage-meta-${gen8}`,
      garageData: `${config.composeProject}-garage-data-${gen8}`,
    },
    network: `${config.composeProject}-net`,
    garageEnabled: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function assertMetadataMatchesConfig(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
): void {
  const mismatches: string[] = [];
  if (metadata.slot !== config.slot) {
    mismatches.push(`slot ${metadata.slot} != ${config.slot}`);
  }
  if (metadata.worktreePath !== config.rootDir) {
    mismatches.push(
      `worktreePath ${metadata.worktreePath} != ${config.rootDir}`,
    );
  }
  if (metadata.worktreeHash !== config.worktreeHash) {
    mismatches.push(
      `worktreeHash ${metadata.worktreeHash} != ${config.worktreeHash}`,
    );
  }
  if (metadata.composeProject !== config.composeProject) {
    mismatches.push(
      `composeProject ${metadata.composeProject} != ${config.composeProject}`,
    );
  }
  const metadataComposeFile = join(config.rootDir, metadata.composeFile);
  if (metadataComposeFile !== config.composeFile) {
    mismatches.push(
      `composeFile ${metadataComposeFile} != ${config.composeFile}`,
    );
  }
  if (mismatches.length > 0) {
    throw new TestEnvError(
      `Test environment metadata belongs to another worktree or slot: ${mismatches.join('; ')}. Refusing to touch foreign test environment state.`,
    );
  }
}
