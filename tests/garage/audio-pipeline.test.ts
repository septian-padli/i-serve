import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { SQL } from 'bun';
import {
  createVocabReference,
  generateVocabReferenceAudio,
} from '../../src/features/learning-content/vocab-reference-service';
import {
  putActivityConfig,
  getActivityConfig,
} from '../../src/features/learning-content/activity-config-service';
import {
  accessAsset,
  getAsset,
  reviewAsset,
} from '../../src/features/learning-content/asset-service';
import {
  computeAudioSha256Hex,
  parsePcmWavBytes,
} from '../../src/features/activity/audio-validation';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  getAssetStorage,
  resetAssetStorageForTests,
  setAssetStorageForTests,
} from '../../src/infrastructure/storage';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createProfile,
  createSealedScenario,
  createSealedUnit,
} from '../database/helpers';

const IMAGE = 'dxflrs/garage:v2.6.0';
const RPC_SECRET =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const containerName = `iserve-b02-garage-${suffix}`;
const bucket = `iserve-b02-test-${suffix}`;
const accessKey = `GKb02${suffix}`;
const secretKey = `b02-secret-${suffix}-0000000000000000`;
const workDir = resolve('.tmp', `b02-garage-${suffix}`);
const metaDir = join(workDir, 'meta');
const dataDir = join(workDir, 'data');
const configPath = resolve('deploy/local/garage.toml');
const TEST_TIMEOUT_MS = 90_000;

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
let containerStarted = false;
let sql: SQL;
let client: DatabaseClient;
let lecturerId = '';
const storageEnvKeys = [
  'ASSET_STORAGE_DRIVER',
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'S3_FORCE_PATH_STYLE',
] as const;
const originalStorageEnv = Object.fromEntries(
  storageEnvKeys.map((key) => [key, process.env[key]]),
) as Record<(typeof storageEnvKeys)[number], string | undefined>;

function startGarage(): boolean {
  const result = docker([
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
    `GARAGE_DEFAULT_SECRET_KEY=${secretKey}`,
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
  ]);
  containerStarted = result.code === 0;
  return result.code === 0;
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

function applyS3Env(): void {
  process.env.ASSET_STORAGE_DRIVER = 's3';
  process.env.S3_ENDPOINT = `http://127.0.0.1:${port}`;
  process.env.S3_REGION = 'garage';
  process.env.S3_BUCKET = bucket;
  process.env.S3_ACCESS_KEY_ID = accessKey;
  process.env.S3_SECRET_ACCESS_KEY = secretKey;
  process.env.S3_FORCE_PATH_STYLE = 'true';
  resetAssetStorageForTests();
}

function restoreEnv(): void {
  for (const key of storageEnvKeys) {
    const value = originalStorageEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  setAssetStorageForTests(null);
  resetAssetStorageForTests();
}

async function allocatePort(): Promise<number> {
  const server = createServer();
  const {
    promise,
    resolve: resolvePort,
    reject,
  } = Promise.withResolvers<number>();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    if (address === null || typeof address === 'string') {
      reject(new Error('could not allocate loopback port'));
      return;
    }
    resolvePort(address.port);
  });
  const allocated = await promise;
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  return allocated;
}

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

describeGarage('B02 persistent learning audio on Garage', () => {
  beforeAll(async () => {
    port = await allocatePort();
    mkdirSync(metaDir, { recursive: true });
    mkdirSync(dataDir, { recursive: true });
    expect(startGarage()).toBe(true);
    expect(waitForHealth()).toBe(true);
    applyS3Env();
    sql = new SQL(testUrl, { max: 2 });
    await runMigrations(testUrl);
    client = createDatabaseClient(testUrl);
    const lecturer = await createProfile(sql, 'lecturer');
    lecturerId = lecturer.profileId;
  }, TEST_TIMEOUT_MS);

  afterAll(async () => {
    restoreEnv();
    try {
      await client?.close();
    } catch {
      // ignore test client close
    }
    try {
      await sql?.close();
    } catch {
      // ignore test SQL close
    }
    if (containerStarted) docker(['rm', '-f', containerName]);
    rmSync(workDir, { recursive: true, force: true });
  }, TEST_TIMEOUT_MS);

  test(
    'generated audio persists across runtime/client recreation and Garage restart',
    async () => {
      const suffixUnit = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      const unitSlug = `b02-garage-unit-${suffixUnit}`;
      const scenarioSlug = `b02-garage-scenario-${suffixUnit}`;
      const { unitId } = await createSealedUnit(sql, unitSlug);
      await createSealedScenario(sql, unitId, scenarioSlug);
      const config = await putActivityConfig(
        client.db,
        unitSlug,
        scenarioSlug,
        'vocab_focus',
        '*',
        null,
        {
          activityType: 'vocab_focus',
          configuration: {
            itemCount: 1,
            minimumScore: '80',
            maxAcademicAttempts: 2,
            selectionPolicy: null,
            progressionPolicy: null,
            referenceAudioEnabled: true,
            referenceAudioReplayLimit: 2,
          },
        },
      );
      if (!config.ok) throw new Error(config.failure.detail);
      const referenceText = 'Reservation';
      const ref = await createVocabReference(
        client.db,
        unitSlug,
        scenarioSlug,
        config.etag,
        {
          referenceText,
          textKind: 'word',
          eligible: true,
          position: 1,
          audioAssetId: null,
        },
      );
      if (!ref.ok) throw new Error(ref.failure.detail);
      const generated = await generateVocabReferenceAudio(client.db, {
        unitSlug,
        scenarioSlug,
        referenceKey: ref.reference.referenceKey,
        lecturerProfileId: lecturerId,
        idempotencyKey: `b02-garage-${crypto.randomUUID()}`,
        ifMatchHeader: ref.etag,
        rawBody: {},
      });
      if (!generated.ok) throw new Error(generated.failure.detail);
      const assetId = generated.asset.assetId;
      const [assetRow] = (await sql`
        SELECT object_key, sha256, byte_size, source_digest, generation_metadata
          FROM app.learning_assets WHERE id = ${assetId}
      `) as Array<{
        object_key: string;
        sha256: string;
        byte_size: number | string;
        source_digest: string;
        generation_metadata: Record<string, unknown>;
      }>;
      expect(assetRow).toBeTruthy();
      expect(assetRow.object_key.startsWith('tts/vocab/')).toBe(true);
      expect(assetRow.source_digest).toBe(
        computeTtsSourceDigest({
          text: referenceText,
          kind: 'vocab_example_audio',
        }),
      );

      // Verify the bytes are truly in the isolated Garage bucket and valid.
      const stored = await getAssetStorage().getStoredObject(
        assetRow.object_key,
      );
      expect(stored).not.toBeNull();
      expect(stored!.bytes.byteLength).toBe(Number(assetRow.byte_size));
      expect(computeAudioSha256Hex(stored!.bytes)).toBe(assetRow.sha256);
      const parsed = parsePcmWavBytes(stored!.bytes);
      expect(parsed.ok).toBe(true);

      // Review through the supported workflow.
      const assetGet = await getAsset(client.db, assetId);
      if (!assetGet.ok) throw new Error(assetGet.failure.detail);
      const reviewed = await reviewAsset(
        client.db,
        assetId,
        lecturerId,
        assetGet.etag,
      );
      if (!reviewed.ok) throw new Error(reviewed.failure.detail);
      expect(reviewed.asset.reviewedAt).not.toBeNull();

      // Simulate an application restart: restart Garage and recreate the
      // storage client and DB client runtime.
      expect(docker(['restart', containerName]).code).toBe(0);
      expect(waitForHealth()).toBe(true);
      resetAssetStorageForTests();
      delete process.env.ASSET_STORAGE_DRIVER;
      applyS3Env();
      await client.close();
      client = createDatabaseClient(testUrl);

      const [persistedRow] = (await sql`
        SELECT object_key, sha256, byte_size, source_digest, reviewed_at,
               reviewed_by
          FROM app.learning_assets WHERE id = ${assetId}
      `) as Array<{
        object_key: string;
        sha256: string;
        byte_size: number | string;
        source_digest: string;
        reviewed_at: Date | null;
        reviewed_by: string | null;
      }>;
      expect(persistedRow.reviewed_at).not.toBeNull();
      expect(persistedRow.reviewed_by).toBe(lecturerId);
      const afterRestart = await getAssetStorage().getStoredObject(
        persistedRow.object_key,
      );
      expect(afterRestart).not.toBeNull();
      expect(computeAudioSha256Hex(afterRestart!.bytes)).toBe(
        persistedRow.sha256,
      );
      expect(afterRestart!.bytes).toEqual(stored!.bytes);

      // Authorized signed playback works after restart; Student generic access
      // remains denied for learning audio.
      const access = await accessAsset(client.db, assetId, 'lecturer');
      expect(access.ok).toBe(true);
      if (!access.ok) return;
      const download = await fetch(access.access.url);
      expect(download.status).toBe(200);
      const downloaded = new Uint8Array(await download.arrayBuffer());
      expect(computeAudioSha256Hex(downloaded)).toBe(persistedRow.sha256);
      expect(Date.parse(access.access.expiresAt)).toBeGreaterThan(Date.now());
      const studentAccess = await accessAsset(client.db, assetId, 'student');
      expect(studentAccess.ok).toBe(false);

      const current = await getActivityConfig(
        client.db,
        unitSlug,
        scenarioSlug,
        'vocab_focus',
      );
      expect(current.ok).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );
});
