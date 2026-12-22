import { randomBytes, randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  TEST_ENV_SLOTS,
  TestEnvError,
  type TestEnvMetadata,
  type TestEnvSecrets,
} from './types';

const GARAGE_BUCKET_PREFIX = 'iserve-testenv-';
const GARAGE_S3_REGION = 'garage';
const DEFAULT_READY_TIMEOUT_MS = 30_000;
const READY_POLL_INTERVAL_MS = 250;
const READY_REQUEST_TIMEOUT_MS = 2_000;
const SMOKE_KEY_PREFIX = 'test-env-smoke';
const RESERVED_PORTS = new Set([
  3000, 3001, 3003, 3100, 3101, 5432, 5433, 5434, 5533, 5534, 3900, 3903, 3910,
  3913,
]);

export function garageS3Endpoint(metadata: TestEnvMetadata): string {
  return `http://127.0.0.1:${metadata.ports.garageS3}`;
}

export function garageAdminEndpoint(metadata: TestEnvMetadata): string {
  return `http://127.0.0.1:${metadata.ports.garageAdmin}`;
}

export function assertGarageIdentity(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
): void {
  if (!TEST_ENV_SLOTS.includes(metadata.slot)) {
    throw new TestEnvError(
      `Garage slot "${metadata.slot}" is not a supported test environment slot.`,
    );
  }
  if (metadata.slot !== secrets.slot) {
    throw new TestEnvError(
      `Garage slot mismatch: metadata has "${metadata.slot}" but secrets have "${secrets.slot}".`,
    );
  }
  if (!secrets.s3AccessKeyId.startsWith(`iserve-${metadata.slot}-`)) {
    throw new TestEnvError(
      `Garage S3 access key does not carry slot "${metadata.slot}" identity.`,
    );
  }
  if (metadata.generation !== secrets.generation) {
    throw new TestEnvError(
      `Garage generation mismatch for slot ${metadata.slot}: metadata and secrets disagree.`,
    );
  }
  const bucket = metadata.garageBucket;
  if (typeof bucket !== 'string' || bucket.length === 0) {
    throw new TestEnvError(
      'Garage bucket is missing from test-env metadata; regenerate the environment.',
    );
  }
  if (bucket !== secrets.garageBucket) {
    throw new TestEnvError(
      'Garage bucket mismatch between metadata and secrets; regenerate the environment.',
    );
  }
  const expectedBucket =
    `iserve-testenv-${metadata.slot}-${metadata.worktreeHash.slice(0, 8)}` +
    `-${metadata.generation.slice(0, 8)}-assets`;
  if (!bucket.includes(metadata.generation.slice(0, 8))) {
    throw new TestEnvError(
      'Garage bucket does not carry this environment generation.',
    );
  }
  assertGarageBucketName(bucket, metadata.slot);
  if (bucket !== expectedBucket) {
    throw new TestEnvError(
      `Garage bucket "${bucket}" does not match the slot, worktree and generation identity for slot ${metadata.slot}.`,
    );
  }
  assertGaragePort('garageS3', metadata.ports.garageS3);
  assertGaragePort('garageAdmin', metadata.ports.garageAdmin);
  if (metadata.ports.garageS3 === metadata.ports.garageAdmin) {
    throw new TestEnvError('Garage S3 and admin ports must be distinct.');
  }
  if (
    metadata.ports.garageS3 === metadata.ports.postgres ||
    metadata.ports.garageAdmin === metadata.ports.postgres
  ) {
    throw new TestEnvError(
      'Garage ports must not collide with the PostgreSQL port.',
    );
  }
  assertLoopbackEndpoint('S3', garageS3Endpoint(metadata));
  assertLoopbackEndpoint('admin', garageAdminEndpoint(metadata));
}

export async function verifyGarageReady(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  options: { timeoutMs?: number } = {},
): Promise<void> {
  assertGarageIdentity(metadata, secrets);
  const timeoutMs = options.timeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TestEnvError(
      `Invalid Garage readiness timeout: ${String(timeoutMs)}ms.`,
    );
  }
  const client = createGarageS3Client(metadata, secrets);
  const deadline = Date.now() + timeoutMs;
  let adminFailure: string | null = 'not checked';
  let s3Failure: string | null = 'not checked';
  try {
    for (;;) {
      const remaining = Math.max(1, deadline - Date.now());
      const requestTimeout = Math.min(READY_REQUEST_TIMEOUT_MS, remaining);
      adminFailure = await checkGarageAdminHealth(
        metadata,
        secrets,
        requestTimeout,
      );
      s3Failure = await checkS3Bucket(
        client,
        secrets.garageBucket,
        requestTimeout,
      );
      if (adminFailure === null && s3Failure === null) return;
      if (Date.now() >= deadline) break;
      const pause = Promise.withResolvers<void>();
      setTimeout(
        () => pause.resolve(),
        Math.min(READY_POLL_INTERVAL_MS, Math.max(1, deadline - Date.now())),
      );
      await pause.promise;
    }
  } finally {
    client.destroy();
  }
  throw new TestEnvError(
    `Garage did not become ready within ${timeoutMs}ms ` +
      `(admin health: ${adminFailure ?? 'ok'}, S3 bucket: ${s3Failure ?? 'ok'}). ` +
      'Check the garage service logs and test-env ports.',
  );
}

export async function smokeGarageObject(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
): Promise<{ key: string }> {
  assertGarageIdentity(metadata, secrets);
  const bucket = secrets.garageBucket;
  const key = `${SMOKE_KEY_PREFIX}/${metadata.slot}/${metadata.generation}/${randomUUID()}.txt`;
  const expected = randomBytes(48);
  const client = createGarageS3Client(metadata, secrets);
  let objectWritten = false;
  let objectDeleted = false;
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: expected,
        ContentType: 'text/plain',
      }),
    );
    objectWritten = true;
    const actual = await readGarageObject(client, bucket, key);
    if (!expected.equals(actual)) {
      throw new TestEnvError(
        `Garage smoke object ${key} did not round-trip the exact bytes written.`,
      );
    }
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    let afterDelete: unknown = null;
    try {
      const stale = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
      );
      const staleBody = stale.Body as unknown as
        { destroy?(): void } | undefined;
      staleBody?.destroy?.();
    } catch (error) {
      afterDelete = error;
    }
    if (afterDelete === null) {
      throw new TestEnvError(
        `Garage smoke object ${key} is still readable after DeleteObject.`,
      );
    }
    if (!isGarageNotFound(afterDelete)) {
      throw new TestEnvError(
        `Garage smoke object ${key} failed after delete with unexpected ` +
          `error ${describeGarageError(afterDelete)}.`,
      );
    }
    objectDeleted = true;
    return { key };
  } catch (error) {
    if (error instanceof TestEnvError) throw error;
    throw new TestEnvError(
      `Garage smoke object test failed: ${describeGarageError(error)}.`,
    );
  } finally {
    if (objectWritten && !objectDeleted) {
      await client
        .send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
        .catch(() => undefined);
    }
    client.destroy();
  }
}

async function readGarageObject(
  client: S3Client,
  bucket: string,
  key: string,
): Promise<Uint8Array> {
  const result = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  const body = result.Body;
  if (!body) {
    throw new TestEnvError(`Garage returned no body for smoke object ${key}.`);
  }
  const stream = body as {
    transformToByteArray(): Promise<Uint8Array>;
    destroy?(): void;
  };
  try {
    return await stream.transformToByteArray();
  } catch (error) {
    stream.destroy?.();
    throw error;
  }
}

async function checkGarageAdminHealth(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  timeoutMs: number,
): Promise<string | null> {
  const url = `${garageAdminEndpoint(metadata)}/v2/GetClusterHealth`;
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${secrets.garageAdminToken}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    await discardFetchBody(response);
    return response.ok ? null : `HTTP ${response.status}`;
  } catch (error) {
    return describeGarageError(error);
  }
}

async function discardFetchBody(response: Response): Promise<void> {
  if (!response.body) return;
  try {
    await response.body.cancel();
  } catch {
    // The body is already closed or unreadable; nothing to release.
  }
}

async function checkS3Bucket(
  client: S3Client,
  bucket: string,
  timeoutMs: number,
): Promise<string | null> {
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }), {
      abortSignal: AbortSignal.timeout(timeoutMs),
    });
    return null;
  } catch (error) {
    return describeGarageError(error);
  }
}

function createGarageS3Client(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
): S3Client {
  return new S3Client({
    endpoint: garageS3Endpoint(metadata),
    region: GARAGE_S3_REGION,
    forcePathStyle: true,
    maxAttempts: 1,
    credentials: {
      accessKeyId: secrets.s3AccessKeyId,
      secretAccessKey: secrets.s3SecretAccessKey,
    },
  });
}

function assertGarageBucketName(bucket: string, slot: string): void {
  if (!bucket.startsWith(GARAGE_BUCKET_PREFIX)) {
    throw new TestEnvError(
      `Garage bucket must start with "${GARAGE_BUCKET_PREFIX}".`,
    );
  }
  if (bucket.length > 63) {
    throw new TestEnvError('Garage bucket name must be at most 63 characters.');
  }
  if (!/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(bucket)) {
    throw new TestEnvError(
      'Garage bucket name must use lowercase letters, digits, dots or hyphens, and start and end with a letter or digit.',
    );
  }
  const suffix = bucket.slice(GARAGE_BUCKET_PREFIX.length);
  if (!suffix.includes(slot) || suffix.length <= slot.length) {
    throw new TestEnvError(
      `Garage bucket must include slot "${slot}" plus a unique generation suffix.`,
    );
  }
}

function assertGaragePort(
  field: 'garageS3' | 'garageAdmin',
  port: number,
): void {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new TestEnvError(
      `Garage ${field} port must be an integer from 1 to 65535, received ${String(port)}.`,
    );
  }
  if (RESERVED_PORTS.has(port)) {
    throw new TestEnvError(
      `Garage ${field} port ${port} collides with a reserved development or test port.`,
    );
  }
}

function assertLoopbackEndpoint(label: string, endpoint: string): void {
  let hostname: string | null = null;
  try {
    hostname = new URL(endpoint).hostname;
  } catch {
    hostname = null;
  }
  if (hostname !== '127.0.0.1') {
    throw new TestEnvError(
      `Garage ${label} endpoint must use the loopback host 127.0.0.1.`,
    );
  }
}

function isGarageNotFound(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as {
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    candidate.name === 'NotFound' ||
    candidate.name === 'NoSuchKey' ||
    candidate.$metadata?.httpStatusCode === 404
  );
}

function describeGarageError(error: unknown): string {
  if (!error || typeof error !== 'object') return 'unknown error';
  const candidate = error as {
    name?: string;
    code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  const name = candidate.name || candidate.code || 'Error';
  const status = candidate.$metadata?.httpStatusCode;
  return typeof status === 'number' ? `${name} (HTTP ${status})` : name;
}
