import { createHash, randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { parsePcmWavBytes } from '../../src/features/activity/audio-validation';
import { getAssetStorageEnvironment } from '../../src/infrastructure/config/env';
import {
  LOCAL_SEED_ACCOUNT_PASSWORD_ENV,
  resolveSeedAccountPassword,
} from './qa-accounts';
import { assertFullLocalSeedEnvironment } from './seed-full-guard';
import { assertLocalComposeTargets } from './local-compose-guard';
import { assertPracticeFixtureCompatibility } from './fixtures/practice-sessions';

export const DUMMY_AUDIO_PATH = new URL(
  '../../public/assets/audio/tts/questions/dummy-audio.wav',
  import.meta.url,
);

/** Reads and validates the supplied dummy WAV without touching the database or bucket. */
export async function inspectDummyAudio(): Promise<{
  byteSize: number;
  sha256: string;
  durationMs: number;
}> {
  const file = Bun.file(DUMMY_AUDIO_PATH);
  if (!(await file.exists())) {
    throw new Error(
      `Required dummy WAV is missing: ${DUMMY_AUDIO_PATH.pathname}; restore the owner-supplied file before seeding`,
    );
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new Error(
      `Dummy WAV is unreadable: ${DUMMY_AUDIO_PATH.pathname}; check local file permissions`,
    );
  }
  if (bytes.byteLength === 0) {
    throw new Error(
      `Dummy WAV is empty or unreadable: ${DUMMY_AUDIO_PATH.pathname}`,
    );
  }
  const parsed = parsePcmWavBytes(bytes);
  if (!parsed.ok) {
    throw new Error(`Dummy WAV is invalid or unsupported: ${parsed.reason}`);
  }
  return {
    byteSize: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    durationMs: parsed.durationMs,
  };
}

/** Validates every destructive/full-seed prerequisite without writing database data. */
export async function preflightFullLocalSeed(
  options: {
    checkPracticeCompatibility?: boolean;
    checkGarageWrite?: boolean;
    checkAccountPassword?: boolean;
  } = {},
  env: Record<string, string | undefined> = process.env,
): Promise<{
  byteSize: number;
  sha256: string;
  durationMs: number;
}> {
  assertFullLocalSeedEnvironment(env);
  if (options.checkAccountPassword) {
    resolveSeedAccountPassword(env, LOCAL_SEED_ACCOUNT_PASSWORD_ENV);
  }
  assertLocalComposeTargets();
  const audio = await inspectDummyAudio();

  const environment = getAssetStorageEnvironment();
  if (environment.driver !== 's3') {
    throw new Error(
      'Full local seed requires persistent S3-compatible Garage storage',
    );
  }
  const client = new S3Client({
    endpoint: environment.endpoint,
    region: environment.region,
    forcePathStyle: environment.forcePathStyle,
    credentials: {
      accessKeyId: environment.accessKeyId,
      secretAccessKey: environment.secretAccessKey,
    },
  });
  let probeKey: string | null = null;
  try {
    await client.send(new HeadBucketCommand({ Bucket: environment.bucket }));
    if (options.checkGarageWrite) {
      probeKey = `local-full-seed/preflight-${randomUUID()}.probe`;
      await client.send(
        new PutObjectCommand({
          Bucket: environment.bucket,
          Key: probeKey,
          Body: 'ok',
          ContentType: 'text/plain',
        }),
      );
      await client.send(
        new DeleteObjectCommand({
          Bucket: environment.bucket,
          Key: probeKey,
        }),
      );
    }
  } catch {
    throw new Error(
      probeKey
        ? 'Local Garage development bucket is not writable; grant the development key write/delete access and run `make garage-verify`'
        : 'Local Garage is unavailable or the configured development bucket is not readable; run `make garage-up` and `make garage-verify`',
    );
  } finally {
    client.destroy();
  }

  if (options.checkPracticeCompatibility) assertPracticeFixtureCompatibility();

  return audio;
}

if (import.meta.main) {
  try {
    const audio = await preflightFullLocalSeed({
      checkPracticeCompatibility: true,
      checkGarageWrite: true,
      checkAccountPassword: true,
    });
    console.log(
      `Full local seed preflight passed: WAV ${audio.byteSize} bytes, ${audio.durationMs} ms, SHA-256 ${audio.sha256}; local database and Garage targets verified.`,
    );
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Full seed preflight failed',
    );
    process.exitCode = 1;
  }
}
