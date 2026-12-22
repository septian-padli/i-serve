export const TEST_ENV_SCHEMA_VERSION = 1 as const;
export const TEST_ENV_SLOTS = ['t1', 't2'] as const;
export type SlotId = (typeof TEST_ENV_SLOTS)[number];

export const TEST_ENV_LABEL_PREFIX = 'com.iserve.test-env';
export const TEST_ENV_LABELS = {
  owner: `${TEST_ENV_LABEL_PREFIX}.owner`,
  slot: `${TEST_ENV_LABEL_PREFIX}.slot`,
  worktree: `${TEST_ENV_LABEL_PREFIX}.worktree`,
  generation: `${TEST_ENV_LABEL_PREFIX}.generation`,
  environment: `${TEST_ENV_LABEL_PREFIX}.environment`,
} as const;

export type EnvironmentStatus = 'starting' | 'ready' | 'stopped' | 'degraded';

export interface TestEnvConfig {
  slot: SlotId;
  rootDir: string;
  worktreeHash: string;
  composeProject: string;
  composeFile: string;
  stateRoot: string;
  portRange: { start: number; end: number };
  developmentPorts: readonly number[];
}

export interface TestEnvPorts {
  postgres: number;
  garageS3: number;
  garageAdmin: number;
}

export interface TestEnvVolumes {
  postgres: string;
  garageMeta: string;
  garageData: string;
}

export interface TestEnvMetadata {
  schemaVersion: typeof TEST_ENV_SCHEMA_VERSION;
  slot: SlotId;
  environmentId: string;
  generation: string;
  worktreePath: string;
  worktreeHash: string;
  composeProject: string;
  composeFile: 'compose.test-env.yaml';
  status: EnvironmentStatus;
  ports: TestEnvPorts;
  volumes: TestEnvVolumes;
  network: string;
  garageEnabled: boolean;
  postgresSystemId?: string;
  garageBucket?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TestEnvSecrets {
  schemaVersion: typeof TEST_ENV_SCHEMA_VERSION;
  slot: SlotId;
  generation: string;
  postgresUser: string;
  postgresPassword: string;
  postgresDatabase: string;
  garageRpcSecret: string;
  garageAdminToken: string;
  s3AccessKeyId: string;
  s3SecretAccessKey: string;
  garageBucket: string;
}

export interface ProcessIdentity {
  pid: number;
  startTime: string;
}

export interface LifecycleLockHandle {
  slot: SlotId;
  token: string;
  lockPath: string;
  owner: ProcessIdentity;
  release(): void;
}

export interface LeaseRecord extends ProcessIdentity {
  schemaVersion: typeof TEST_ENV_SCHEMA_VERSION;
  slot: SlotId;
  token: string;
  purpose: string;
  acquiredAt: string;
}

export interface LeaseHandle {
  slot: SlotId;
  token: string;
  path: string;
  owner: ProcessIdentity;
  release(): boolean;
}

export type LeaseState =
  | { status: 'none' }
  | { status: 'active'; lease: LeaseRecord }
  | { status: 'stale'; lease: LeaseRecord };

export class TestEnvError extends Error {
  constructor(
    message: string,
    readonly exitCode = 1,
  ) {
    super(message);
    this.name = 'TestEnvError';
  }
}

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

export type EnvRecord = Record<string, string | undefined>;
