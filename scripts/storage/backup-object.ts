import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

export type BackupEnvironment = 'staging' | 'production';

export interface BackupS3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export interface BackupObjectSummary {
  key: string;
  size: number;
  lastModified: Date;
}

export interface BackupObjectClient {
  putObject(params: {
    bucket: string;
    key: string;
    body: Uint8Array;
    metadata: Record<string, string>;
  }): Promise<void>;
  getObject(params: {
    bucket: string;
    key: string;
  }): Promise<{ body: Uint8Array; metadata: Record<string, string> }>;
  listObjects(params: {
    bucket: string;
    prefix: string;
  }): Promise<BackupObjectSummary[]>;
  deleteObjects(params: { bucket: string; keys: string[] }): Promise<void>;
}

const BACKUP_PREFIX_ROOT = 'db-backups';

function firstNonEmpty(
  ...values: Array<string | undefined>
): string | undefined {
  for (const val of values) {
    const trimmed = val?.trim();
    if (trimmed && trimmed.length > 0) return trimmed;
  }
  return undefined;
}

export function resolveBackupS3Config(
  env: Record<string, string | undefined>,
): BackupS3Config {
  const endpoint = firstNonEmpty(env.BACKUP_S3_ENDPOINT, env.S3_ENDPOINT);
  const region = firstNonEmpty(env.BACKUP_S3_REGION, env.S3_REGION) ?? 'auto';
  const bucket = firstNonEmpty(env.BACKUP_S3_BUCKET, env.S3_BUCKET);
  const accessKeyId = firstNonEmpty(
    env.BACKUP_S3_ACCESS_KEY_ID,
    env.S3_ACCESS_KEY_ID,
  );
  const secretAccessKey = firstNonEmpty(
    env.BACKUP_S3_SECRET_ACCESS_KEY,
    env.S3_SECRET_ACCESS_KEY,
  );
  const forcePathStyleRaw = firstNonEmpty(
    env.BACKUP_S3_FORCE_PATH_STYLE,
    env.S3_FORCE_PATH_STYLE,
  );

  const missing: string[] = [];
  if (!endpoint) missing.push('BACKUP_S3_ENDPOINT/S3_ENDPOINT');
  if (!bucket) missing.push('BACKUP_S3_BUCKET/S3_BUCKET');
  if (!accessKeyId) missing.push('BACKUP_S3_ACCESS_KEY_ID/S3_ACCESS_KEY_ID');
  if (!secretAccessKey) {
    missing.push('BACKUP_S3_SECRET_ACCESS_KEY/S3_SECRET_ACCESS_KEY');
  }

  if (missing.length > 0) {
    throw new Error(
      `Incomplete backup storage configuration: missing ${missing.join(', ')}`,
    );
  }

  return {
    endpoint: endpoint!,
    region,
    bucket: bucket!,
    accessKeyId: accessKeyId!,
    secretAccessKey: secretAccessKey!,
    forcePathStyle: forcePathStyleRaw === 'true',
  };
}

export function buildBackupObjectKey(
  environment: BackupEnvironment,
  timestamp: Date = new Date(),
): string {
  const iso = timestamp.toISOString();
  const compact =
    iso.slice(0, 4) +
    iso.slice(5, 7) +
    iso.slice(8, 10) +
    'T' +
    iso.slice(11, 13) +
    iso.slice(14, 16) +
    iso.slice(17, 19) +
    'Z';
  return `${BACKUP_PREFIX_ROOT}/${environment}/${compact}.dump.enc`;
}

export function selectExpiredBackupKeys(
  objects: readonly BackupObjectSummary[],
  retentionDays: number,
  now: Date = new Date(),
): string[] {
  const safeDays = Math.max(1, Math.trunc(retentionDays));
  const cutoffMs = now.getTime() - safeDays * 86_400_000;
  const eligible = objects
    .filter((obj) => obj.key.startsWith(`${BACKUP_PREFIX_ROOT}/`))
    .slice()
    .sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime());

  if (eligible.length <= 1) return [];

  // Always preserve the newest backup even if all backups exceed retention.
  const [, ...older] = eligible;
  return older
    .filter((obj) => obj.lastModified.getTime() < cutoffMs)
    .map((obj) => obj.key);
}

export function computeSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function putBackupObject(
  client: BackupObjectClient,
  bucket: string,
  environment: BackupEnvironment,
  key: string,
  bytes: Uint8Array,
): Promise<{ key: string; bytes: number; sha256: string }> {
  if (bytes.byteLength === 0) {
    throw new Error('Refusing to upload an empty backup object');
  }
  const sha256 = computeSha256(bytes);
  await client.putObject({
    bucket,
    key,
    body: bytes,
    metadata: { sha256, environment },
  });
  return { key, bytes: bytes.byteLength, sha256 };
}

export async function getBackupObject(
  client: BackupObjectClient,
  bucket: string,
  key: string,
): Promise<{ key: string; body: Uint8Array; sha256: string }> {
  const { body, metadata } = await client.getObject({ bucket, key });
  const actualSha256 = computeSha256(body);
  const expectedSha256 = metadata.sha256;
  if (expectedSha256 && expectedSha256 !== actualSha256) {
    throw new Error(
      `Backup SHA-256 mismatch for ${key}: expected ${expectedSha256}, got ${actualSha256}`,
    );
  }
  return { key, body, sha256: actualSha256 };
}

export async function listBackupObjects(
  client: BackupObjectClient,
  bucket: string,
  environment: BackupEnvironment,
): Promise<BackupObjectSummary[]> {
  const items = await client.listObjects({
    bucket,
    prefix: `${BACKUP_PREFIX_ROOT}/${environment}/`,
  });
  return items
    .slice()
    .sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime());
}

export async function pruneBackupObjects(
  client: BackupObjectClient,
  bucket: string,
  environment: BackupEnvironment,
  retentionDays: number,
  now: Date = new Date(),
): Promise<{ deletedCount: number; deletedKeys: string[] }> {
  const items = await listBackupObjects(client, bucket, environment);
  const expired = selectExpiredBackupKeys(items, retentionDays, now);
  if (expired.length > 0) {
    await client.deleteObjects({ bucket, keys: expired });
  }
  return { deletedCount: expired.length, deletedKeys: expired };
}

export function createAwsBackupObjectClient(
  config: BackupS3Config,
): BackupObjectClient {
  const s3 = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return {
    async putObject({ bucket, key, body, metadata }) {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: 'application/octet-stream',
          Metadata: metadata,
        }),
      );
    },
    async getObject({ bucket, key }) {
      const res = await s3.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
      );
      if (!res.Body) {
        throw new Error(`Empty response body for backup object ${key}`);
      }
      const bytes = await res.Body.transformToByteArray();
      const metadata: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.Metadata ?? {})) {
        metadata[k.toLowerCase()] = v;
      }
      return { body: bytes, metadata };
    },
    async listObjects({ bucket, prefix }) {
      const collected: BackupObjectSummary[] = [];
      let continuationToken: string | undefined;
      do {
        const res = await s3.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          }),
        );
        for (const item of res.Contents ?? []) {
          if (item.Key && item.LastModified) {
            collected.push({
              key: item.Key,
              size: item.Size ?? 0,
              lastModified: item.LastModified,
            });
          }
        }
        continuationToken = res.IsTruncated
          ? res.NextContinuationToken
          : undefined;
      } while (continuationToken);
      return collected;
    },
    async deleteObjects({ bucket, keys }) {
      for (let i = 0; i < keys.length; i += 1000) {
        const chunk = keys.slice(i, i + 1000);
        await s3.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: chunk.map((Key) => ({ Key })) },
          }),
        );
      }
    },
  };
}

function parseFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

function parseEnvFlag(args: string[]): BackupEnvironment {
  const val = parseFlag(args, '--env');
  if (val === 'staging' || val === 'production') return val;
  throw new Error('--env must be "staging" or "production"');
}

async function readStdinBytes(): Promise<Uint8Array> {
  return new Uint8Array(await Bun.stdin.arrayBuffer());
}

async function runCli(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (!command) {
    throw new Error('Usage: backup-object.ts <put|get|list|prune> [flags]');
  }

  const config = resolveBackupS3Config(process.env);
  const client = createAwsBackupObjectClient(config);

  if (command === 'put') {
    const environment = parseEnvFlag(args);
    const key =
      parseFlag(args, '--key') ?? buildBackupObjectKey(environment, new Date());
    const filePath = parseFlag(args, '--file');
    const bytes = filePath
      ? new Uint8Array(readFileSync(filePath))
      : await readStdinBytes();
    const res = await putBackupObject(
      client,
      config.bucket,
      environment,
      key,
      bytes,
    );
    console.log(JSON.stringify(res));
    return;
  }

  if (command === 'list') {
    const environment = parseEnvFlag(args);
    const items = await listBackupObjects(client, config.bucket, environment);
    console.log(
      JSON.stringify(
        items.map((item) => ({
          key: item.key,
          size: item.size,
          lastModified: item.lastModified.toISOString(),
        })),
      ),
    );
    return;
  }

  if (command === 'get') {
    let key = parseFlag(args, '--key');
    if (!key && args.includes('--latest')) {
      const environment = parseEnvFlag(args);
      const items = await listBackupObjects(client, config.bucket, environment);
      const latest = items[0];
      if (!latest) {
        throw new Error(`No backup objects found for ${environment}`);
      }
      key = latest.key;
    }
    if (!key) {
      throw new Error('Provide --key <objectKey> or --latest --env <env>');
    }
    const res = await getBackupObject(client, config.bucket, key);
    const outPath = parseFlag(args, '--out');
    if (outPath) {
      writeFileSync(outPath, res.body);
      console.log(
        JSON.stringify({
          key: res.key,
          bytes: res.body.byteLength,
          sha256: res.sha256,
        }),
      );
    } else {
      process.stdout.write(res.body);
    }
    return;
  }

  if (command === 'prune') {
    const environment = parseEnvFlag(args);
    const daysRaw = parseFlag(args, '--retention-days') ?? '14';
    const days = Number.parseInt(daysRaw, 10);
    if (!Number.isFinite(days) || days < 1) {
      throw new Error('--retention-days must be a positive integer');
    }
    const res = await pruneBackupObjects(
      client,
      config.bucket,
      environment,
      days,
    );
    console.log(JSON.stringify(res));
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

if (import.meta.main) {
  runCli().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
