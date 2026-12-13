import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';

// Lifecycle proof for the Garage native bootstrap used by compose.yaml and
// deploy/staging/compose.yaml. Everything here is disposable: one uniquely
// named container, bind-mounted data directories under .tmp, and a free
// loopback port. Nothing touches existing compose projects or volumes.

const IMAGE = 'dxflrs/garage:v2.6.0';
const RPC_SECRET =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const containerName = `iserve-garage-test-${suffix}`;
const bucket = `iserve-garage-test-${suffix}`;
const accessKey = `GKtest${suffix}`;
const secretKey = `test-secret-${suffix}-0000000000000000`;
const workDir = resolve('.tmp', `garage-test-${suffix}`);
const metaDir = join(workDir, 'meta');
const dataDir = join(workDir, 'data');
const configPath = resolve('deploy/local/garage.toml');
const TEST_TIMEOUT_MS = 60_000;

function docker(args: string[]): { code: number; output: string } {
  const result = Bun.spawnSync(['docker', ...args], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return {
    code: result.exitCode,
    output: `${String(result.stdout)}${String(result.stderr)}`.trim(),
  };
}

const dockerAvailable =
  docker(['version', '--format', '{{.Server.Version}}']).code === 0;
const imageAvailable =
  dockerAvailable && docker(['image', 'inspect', IMAGE]).code === 0;
const describeGarage = imageAvailable ? describe : describe.skip;

let port = 0;
let client: S3Client;

function startGarage(secret: string): string {
  return docker([
    'run',
    '-d',
    '--name',
    containerName,
    '-p',
    `127.0.0.1:${port}:3900`,
    '--entrypoint',
    '/garage',
    '-e',
    `GARAGE_RPC_SECRET=${RPC_SECRET}`,
    '-e',
    `GARAGE_DEFAULT_ACCESS_KEY=${accessKey}`,
    '-e',
    `GARAGE_DEFAULT_SECRET_KEY=${secret}`,
    '-e',
    `GARAGE_DEFAULT_BUCKET=${bucket}`,
    '-v',
    `${configPath}:/etc/garage.toml:ro`,
    '-v',
    `${metaDir}:/var/lib/garage/meta`,
    '-v',
    `${dataDir}:/var/lib/garage/data`,
    IMAGE,
    'server',
    '--single-node',
    '--default-bucket',
  ]).output;
}

function removeContainer(): void {
  docker(['rm', '-f', containerName]);
}

function waitForHealth(timeoutMs = 30_000): boolean {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (
      docker([
        'exec',
        containerName,
        '/garage',
        '-c',
        '/etc/garage.toml',
        'health',
      ]).code === 0
    ) {
      return true;
    }
    Bun.sleepSync(500);
  }
  return false;
}

async function putObject(key: string, body: string): Promise<void> {
  await client.send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: body }),
  );
}

async function getObject(key: string): Promise<string> {
  const response = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  const body = response.Body;
  if (!body) throw new Error(`missing body for ${key}`);
  return body.transformToString();
}

describeGarage('Garage native bootstrap', () => {
  beforeAll(async () => {
    mkdirSync(metaDir, { recursive: true });
    mkdirSync(dataDir, { recursive: true });
    const server = createServer();
    const {
      promise: portPromise,
      resolve: resolvePort,
      reject,
    } = Promise.withResolvers<number>();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        reject(new Error('could not allocate a loopback port'));
        return;
      }
      resolvePort(address.port);
    });
    port = await portPromise;
    const { promise: closed, resolve: resolveClose } =
      Promise.withResolvers<void>();
    server.close(() => resolveClose());
    await closed;

    client = new S3Client({
      region: 'garage',
      endpoint: `http://127.0.0.1:${port}`,
      forcePathStyle: true,
      credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
    });
  }, TEST_TIMEOUT_MS);

  afterAll(() => {
    removeContainer();
    rmSync(workDir, { recursive: true, force: true });
  }, TEST_TIMEOUT_MS);

  test(
    'fresh volume initialises the cluster, key and bucket',
    async () => {
      expect(startGarage(secretKey)).not.toBe('');
      expect(waitForHealth()).toBe(true);

      await client.send(new HeadBucketCommand({ Bucket: bucket }));

      await putObject('lifecycle.txt', 'first-run');
      expect(await getObject('lifecycle.txt')).toBe('first-run');

      await client.send(
        new DeleteObjectCommand({ Bucket: bucket, Key: 'lifecycle.txt' }),
      );
      const deleted = await client
        .send(new GetObjectCommand({ Bucket: bucket, Key: 'lifecycle.txt' }))
        .catch((error: unknown) => error);
      if (!(deleted instanceof Error)) {
        throw new Error('deleting an object should make the key unreadable');
      }
      expect(deleted.name).toBe('NoSuchKey');
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'restarting the container preserves objects',
    async () => {
      await putObject('restart.txt', 'survives-restart');
      expect(docker(['restart', containerName]).code).toBe(0);
      expect(waitForHealth()).toBe(true);
      expect(await getObject('restart.txt')).toBe('survives-restart');
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'recreating the container on the same volumes preserves objects and bootstraps idempotently',
    async () => {
      expect(docker(['rm', '-f', containerName]).code).toBe(0);
      startGarage(secretKey);
      expect(waitForHealth()).toBe(true);

      const logs = docker(['logs', containerName]).output;
      expect(logs).not.toContain('Error:');
      expect(await getObject('restart.txt')).toBe('survives-restart');
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'a conflicting secret fails the container with the documented error',
    async () => {
      expect(docker(['rm', '-f', containerName]).code).toBe(0);
      startGarage(`different-secret-${suffix}-1111111111111111`);

      const deadline = Date.now() + 30_000;
      let status = 'running';
      while (Date.now() < deadline) {
        status = docker([
          'inspect',
          '--format',
          '{{.State.Status}}',
          containerName,
        ]).output;
        if (status === 'exited') break;
        Bun.sleepSync(500);
      }
      expect(status).toBe('exited');

      const exitCode = docker([
        'inspect',
        '--format',
        '{{.State.ExitCode}}',
        containerName,
      ]).output;
      expect(exitCode).not.toBe('0');

      const logs = docker(['logs', containerName]).output;
      expect(logs).toContain(
        'is associated with a secret key different than the one given in GARAGE_DEFAULT_SECRET_KEY',
      );
    },
    TEST_TIMEOUT_MS,
  );
});
