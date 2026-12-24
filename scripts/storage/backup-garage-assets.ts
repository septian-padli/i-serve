import { createHash } from 'node:crypto';
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

export type AssetBackupEnvironment = 'staging' | 'production';

export interface AssetStoreConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export interface AssetBackupConfig {
  environment: AssetBackupEnvironment;
  asset: AssetStoreConfig;
  backup: AssetStoreConfig;
}

export interface AssetObjectSummary {
  key: string;
  size: number;
}

export interface AssetObjectClient {
  listObjects(params: {
    bucket: string;
    prefix?: string;
  }): Promise<AssetObjectSummary[]>;
  getObject(params: { bucket: string; key: string }): Promise<{
    body: Uint8Array;
    contentType: string;
    metadata: Record<string, string>;
  }>;
  putObject(params: {
    bucket: string;
    key: string;
    body: Uint8Array;
    contentType: string;
    metadata: Record<string, string>;
  }): Promise<void>;
}

export interface AssetBackupEntry {
  key: string;
  backupKey: string;
  size: number;
  sha256: string;
  contentType: string;
  metadata: Record<string, string>;
}

export interface AssetBackupManifest {
  version: 1;
  environment: AssetBackupEnvironment;
  assetBucket: string;
  createdAt: string;
  objectCount: number;
  totalBytes: number;
  entries: AssetBackupEntry[];
}

export interface AssetBackupResult {
  manifestKey: string;
  manifestSha256: string;
  manifest: AssetBackupManifest;
  verifiedObjects: number;
}

export interface AssetRestoreResult {
  manifestKey: string;
  manifest: AssetBackupManifest;
  restoredObjects: number;
  verifiedObjects: number;
}

export class AssetBackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AssetBackupError';
  }
}

const ASSET_BACKUP_ROOT = 'asset-backups';
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const MANIFEST_KEY_PATTERN =
  /^asset-backups\/(staging|production)\/[0-9]{8}T[0-9]{6}Z\/manifest\.json$/;

function firstNonEmpty(
  ...values: Array<string | undefined>
): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function normalizeEndpoint(endpoint: string): string {
  return endpoint.trim().replace(/\/+$/, '').toLowerCase();
}

function requireStoreConfig(
  prefix: 'S3' | 'BACKUP_S3',
  env: Record<string, string | undefined>,
  forcePathStyle: boolean,
): AssetStoreConfig {
  const endpoint = firstNonEmpty(
    prefix === 'S3' ? env.S3_ENDPOINT : env.BACKUP_S3_ENDPOINT,
  );
  const bucket = firstNonEmpty(
    prefix === 'S3' ? env.S3_BUCKET : env.BACKUP_S3_BUCKET,
  );
  const accessKeyId = firstNonEmpty(
    prefix === 'S3' ? env.S3_ACCESS_KEY_ID : env.BACKUP_S3_ACCESS_KEY_ID,
  );
  const secretAccessKey = firstNonEmpty(
    prefix === 'S3'
      ? env.S3_SECRET_ACCESS_KEY
      : env.BACKUP_S3_SECRET_ACCESS_KEY,
  );
  const missing: string[] = [];
  if (!endpoint) missing.push(`${prefix}_ENDPOINT`);
  if (!bucket) missing.push(`${prefix}_BUCKET`);
  if (!accessKeyId) missing.push(`${prefix}_ACCESS_KEY_ID`);
  if (!secretAccessKey) missing.push(`${prefix}_SECRET_ACCESS_KEY`);
  if (missing.length > 0) {
    throw new AssetBackupError(
      `Incomplete ${prefix} storage configuration: missing ${missing.join(', ')}`,
    );
  }
  return {
    endpoint: endpoint!,
    region:
      firstNonEmpty(prefix === 'S3' ? env.S3_REGION : env.BACKUP_S3_REGION) ??
      'auto',
    bucket: bucket!,
    accessKeyId: accessKeyId!,
    secretAccessKey: secretAccessKey!,
    forcePathStyle,
  };
}

function containsEnvironmentToken(bucket: string, token: string): boolean {
  return new RegExp(`(^|[._-])${token}([._-]|$)`, 'i').test(bucket);
}

/**
 * Resolves the asset and backup targets. The garage asset backup always uses a
 * dedicated `BACKUP_S3_*` target: it never falls back to the asset `S3_*`
 * endpoint or bucket. Staging also requires a different endpoint, and bucket
 * names carrying the opposite environment token are refused.
 */
export function resolveAssetBackupConfig(
  environment: AssetBackupEnvironment,
  env: Record<string, string | undefined>,
): AssetBackupConfig {
  const driver = firstNonEmpty(env.ASSET_STORAGE_DRIVER);
  if (driver !== 's3') {
    throw new AssetBackupError(
      'ASSET_STORAGE_DRIVER must be s3 for the Garage asset backup',
    );
  }
  const asset = requireStoreConfig(
    'S3',
    env,
    firstNonEmpty(env.S3_FORCE_PATH_STYLE) !== 'false',
  );
  const backup = requireStoreConfig(
    'BACKUP_S3',
    env,
    firstNonEmpty(env.BACKUP_S3_FORCE_PATH_STYLE) === 'true',
  );

  if (asset.bucket === backup.bucket) {
    throw new AssetBackupError(
      'Asset backup bucket must differ from the asset bucket',
    );
  }
  if (
    environment === 'staging' &&
    normalizeEndpoint(asset.endpoint) === normalizeEndpoint(backup.endpoint)
  ) {
    throw new AssetBackupError(
      'Asset backup endpoint must differ from the staging asset endpoint',
    );
  }
  for (const bucket of [asset.bucket, backup.bucket]) {
    const opposite = environment === 'staging' ? 'prod' : 'staging';
    const oppositeLong = environment === 'staging' ? 'production' : 'staging';
    if (
      containsEnvironmentToken(bucket, opposite) ||
      containsEnvironmentToken(bucket, oppositeLong)
    ) {
      throw new AssetBackupError(
        `Bucket ${bucket} is not allowed for the ${environment} asset backup`,
      );
    }
  }
  return { environment, asset, backup };
}

function compactTimestamp(timestamp: Date): string {
  const iso = timestamp.toISOString();
  return (
    iso.slice(0, 4) +
    iso.slice(5, 7) +
    iso.slice(8, 10) +
    'T' +
    iso.slice(11, 13) +
    iso.slice(14, 16) +
    iso.slice(17, 19) +
    'Z'
  );
}

export function buildAssetBackupPrefix(
  environment: AssetBackupEnvironment,
  timestamp: Date = new Date(),
): string {
  return `${ASSET_BACKUP_ROOT}/${environment}/${compactTimestamp(timestamp)}/`;
}

export function computeAssetSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMetadata(value: unknown, key: string): Record<string, string> {
  if (!isRecord(value)) {
    throw new AssetBackupError(
      `Manifest metadata for ${key} must be an object`,
    );
  }
  const metadata: Record<string, string> = {};
  for (const [metaKey, metaValue] of Object.entries(value)) {
    if (!metaKey || typeof metaValue !== 'string') {
      throw new AssetBackupError(
        `Manifest metadata for ${key} must contain string values`,
      );
    }
    metadata[metaKey] = metaValue;
  }
  return metadata;
}

export function parseAssetBackupManifest(
  input: string | Uint8Array,
): AssetBackupManifest {
  const text =
    typeof input === 'string' ? input : new TextDecoder().decode(input);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AssetBackupError('Asset backup manifest is not valid JSON');
  }
  if (!isRecord(raw)) {
    throw new AssetBackupError('Asset backup manifest must be a JSON object');
  }
  if (raw.version !== 1) {
    throw new AssetBackupError('Unsupported asset backup manifest version');
  }
  if (raw.environment !== 'staging' && raw.environment !== 'production') {
    throw new AssetBackupError('Asset backup manifest environment is invalid');
  }
  if (typeof raw.assetBucket !== 'string' || !raw.assetBucket.trim()) {
    throw new AssetBackupError('Asset backup manifest assetBucket is invalid');
  }
  if (typeof raw.createdAt !== 'string' || !raw.createdAt.trim()) {
    throw new AssetBackupError('Asset backup manifest createdAt is invalid');
  }
  if (!Array.isArray(raw.entries)) {
    throw new AssetBackupError(
      'Asset backup manifest entries must be an array',
    );
  }
  if (
    typeof raw.objectCount !== 'number' ||
    !Number.isInteger(raw.objectCount) ||
    raw.objectCount < 0
  ) {
    throw new AssetBackupError('Asset backup manifest objectCount is invalid');
  }
  if (
    typeof raw.totalBytes !== 'number' ||
    !Number.isInteger(raw.totalBytes) ||
    raw.totalBytes < 0
  ) {
    throw new AssetBackupError('Asset backup manifest totalBytes is invalid');
  }

  const entries: AssetBackupEntry[] = [];
  const seenKeys = new Set<string>();
  let totalBytes = 0;
  for (const rawEntry of raw.entries) {
    if (!isRecord(rawEntry)) {
      throw new AssetBackupError('Asset backup manifest entry is invalid');
    }
    const key = rawEntry.key;
    const backupKey = rawEntry.backupKey;
    const sha256 = rawEntry.sha256;
    const contentType = rawEntry.contentType;
    const size = rawEntry.size;
    if (typeof key !== 'string' || key.length === 0 || seenKeys.has(key)) {
      throw new AssetBackupError(
        'Asset backup manifest entry key is missing or duplicated',
      );
    }
    if (
      typeof backupKey !== 'string' ||
      !backupKey.startsWith(`${ASSET_BACKUP_ROOT}/`)
    ) {
      throw new AssetBackupError(
        `Asset backup manifest backupKey is invalid for ${key}`,
      );
    }
    if (typeof sha256 !== 'string' || !SHA256_PATTERN.test(sha256)) {
      throw new AssetBackupError(
        `Asset backup manifest sha256 is invalid for ${key}`,
      );
    }
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 0) {
      throw new AssetBackupError(
        `Asset backup manifest size is invalid for ${key}`,
      );
    }
    if (typeof contentType !== 'string' || contentType.length === 0) {
      throw new AssetBackupError(
        `Asset backup manifest contentType is invalid for ${key}`,
      );
    }
    const metadata = parseMetadata(rawEntry.metadata ?? {}, key);
    seenKeys.add(key);
    totalBytes += size;
    entries.push({ key, backupKey, size, sha256, contentType, metadata });
  }

  if (raw.objectCount !== entries.length || raw.totalBytes !== totalBytes) {
    throw new AssetBackupError(
      'Asset backup manifest counts do not match its entries',
    );
  }
  return {
    version: 1,
    environment: raw.environment,
    assetBucket: raw.assetBucket,
    createdAt: raw.createdAt,
    objectCount: raw.objectCount,
    totalBytes: raw.totalBytes,
    entries,
  };
}

function assertManifestKey(
  environment: AssetBackupEnvironment,
  manifestKey: string,
): void {
  if (!MANIFEST_KEY_PATTERN.test(manifestKey)) {
    throw new AssetBackupError(
      `Manifest key must be under ${ASSET_BACKUP_ROOT}/${environment}/`,
    );
  }
  if (!manifestKey.startsWith(`${ASSET_BACKUP_ROOT}/${environment}/`)) {
    throw new AssetBackupError(
      `Manifest key does not belong to the ${environment} asset backup`,
    );
  }
}

async function findLatestManifestKey(
  backupClient: AssetObjectClient,
  config: AssetBackupConfig,
): Promise<string> {
  const prefix = `${ASSET_BACKUP_ROOT}/${config.environment}/`;
  const objects = await backupClient.listObjects({
    bucket: config.backup.bucket,
    prefix,
  });
  const keys = objects
    .map((object) => object.key)
    .filter((key) => key.endsWith('/manifest.json'))
    .filter((key) => MANIFEST_KEY_PATTERN.test(key))
    .filter((key) => key.startsWith(prefix))
    .sort()
    .reverse();
  const latest = keys[0];
  if (!latest) {
    throw new AssetBackupError(
      `No ${config.environment} asset backup manifest found`,
    );
  }
  return latest;
}

interface LoadedAssetBackup {
  manifestKey: string;
  manifest: AssetBackupManifest;
  objects: Map<string, { body: Uint8Array; contentType: string }>;
}

async function loadVerifiedAssetBackup(
  backupClient: AssetObjectClient,
  config: AssetBackupConfig,
  requestedManifestKey?: string,
): Promise<LoadedAssetBackup> {
  const manifestKey =
    requestedManifestKey ?? (await findLatestManifestKey(backupClient, config));
  assertManifestKey(config.environment, manifestKey);

  const manifestObject = await backupClient.getObject({
    bucket: config.backup.bucket,
    key: manifestKey,
  });
  const manifest = parseAssetBackupManifest(manifestObject.body);
  if (manifest.environment !== config.environment) {
    throw new AssetBackupError(
      `Manifest environment ${manifest.environment} does not match ${config.environment}`,
    );
  }
  if (manifest.assetBucket !== config.asset.bucket) {
    throw new AssetBackupError(
      'Manifest asset bucket does not match the configured asset bucket',
    );
  }

  const prefix = manifestKey.slice(0, manifestKey.lastIndexOf('/') + 1);
  const expectedObjects = new Map<string, { sha256: string; size: number }>();
  for (const entry of manifest.entries) {
    const expectedBackupKey = `${prefix}objects/${entry.sha256}`;
    if (entry.backupKey !== expectedBackupKey) {
      throw new AssetBackupError(
        `Manifest backupKey for ${entry.key} is outside its backup prefix`,
      );
    }
    const existing = expectedObjects.get(entry.backupKey);
    if (existing && existing.sha256 !== entry.sha256) {
      throw new AssetBackupError('Manifest backup object hash conflict');
    }
    expectedObjects.set(entry.backupKey, {
      sha256: entry.sha256,
      size: entry.size,
    });
  }

  const listed = await backupClient.listObjects({
    bucket: config.backup.bucket,
    prefix,
  });
  const listedByKey = new Map<string, number>();
  for (const item of listed) {
    if (listedByKey.has(item.key)) {
      throw new AssetBackupError(`Duplicate backup listing for ${item.key}`);
    }
    listedByKey.set(item.key, item.size);
  }
  const expectedKeys = new Set([manifestKey, ...expectedObjects.keys()]);
  const missing = [...expectedKeys].filter((key) => !listedByKey.has(key));
  if (missing.length > 0) {
    throw new AssetBackupError(
      `Backup is missing object(s): ${missing.sort().join(', ')}`,
    );
  }
  const orphan = [...listedByKey.keys()]
    .filter((key) => !expectedKeys.has(key))
    .sort();
  if (orphan.length > 0) {
    throw new AssetBackupError(
      `Backup contains orphan object(s): ${orphan.join(', ')}`,
    );
  }

  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  for (const [backupKey, expected] of [...expectedObjects.entries()].sort(
    ([a], [b]) => a.localeCompare(b),
  )) {
    const listedSize = listedByKey.get(backupKey);
    if (listedSize !== expected.size) {
      throw new AssetBackupError(
        `Backup object size mismatch for ${backupKey}`,
      );
    }
    const fetched = await backupClient.getObject({
      bucket: config.backup.bucket,
      key: backupKey,
    });
    if (fetched.body.byteLength !== expected.size) {
      throw new AssetBackupError(
        `Backup object size mismatch for ${backupKey}`,
      );
    }
    const actualSha = computeAssetSha256(fetched.body);
    if (actualSha !== expected.sha256) {
      throw new AssetBackupError(
        `Backup object checksum mismatch for ${backupKey}`,
      );
    }
    objects.set(backupKey, {
      body: fetched.body,
      contentType: fetched.contentType || 'application/octet-stream',
    });
  }

  return { manifestKey, manifest, objects };
}

export async function backupGarageAssets(
  assetClient: AssetObjectClient,
  backupClient: AssetObjectClient,
  config: AssetBackupConfig,
  now: Date = new Date(),
): Promise<AssetBackupResult> {
  const listedAssets = await assetClient.listObjects({
    bucket: config.asset.bucket,
  });
  const seenKeys = new Set<string>();
  for (const item of listedAssets) {
    if (!item.key || seenKeys.has(item.key)) {
      throw new AssetBackupError(
        'Asset listing contains an empty or duplicate key',
      );
    }
    seenKeys.add(item.key);
  }
  const sortedAssets = listedAssets
    .slice()
    .sort((a, b) => a.key.localeCompare(b.key));

  const prefix = buildAssetBackupPrefix(config.environment, now);
  const entries: AssetBackupEntry[] = [];
  const uploaded = new Map<string, string>();
  let totalBytes = 0;

  for (const item of sortedAssets) {
    const fetched = await assetClient.getObject({
      bucket: config.asset.bucket,
      key: item.key,
    });
    if (fetched.body.byteLength !== item.size) {
      throw new AssetBackupError(
        `Asset object size changed while reading ${item.key}`,
      );
    }
    const sha256 = computeAssetSha256(fetched.body);
    const backupKey = `${prefix}objects/${sha256}`;
    if (!uploaded.has(sha256)) {
      await backupClient.putObject({
        bucket: config.backup.bucket,
        key: backupKey,
        body: fetched.body,
        contentType: fetched.contentType || 'application/octet-stream',
        metadata: { ...fetched.metadata, sha256 },
      });
      uploaded.set(sha256, backupKey);
    }
    entries.push({
      key: item.key,
      backupKey,
      size: fetched.body.byteLength,
      sha256,
      contentType: fetched.contentType || 'application/octet-stream',
      metadata: { ...fetched.metadata },
    });
    totalBytes += fetched.body.byteLength;
  }

  const manifest: AssetBackupManifest = {
    version: 1,
    environment: config.environment,
    assetBucket: config.asset.bucket,
    createdAt: now.toISOString(),
    objectCount: entries.length,
    totalBytes,
    entries,
  };
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const manifestKey = `${prefix}manifest.json`;
  const manifestSha256 = computeAssetSha256(manifestBytes);
  await backupClient.putObject({
    bucket: config.backup.bucket,
    key: manifestKey,
    body: manifestBytes,
    contentType: 'application/json',
    metadata: {
      sha256: manifestSha256,
      environment: config.environment,
    },
  });

  const verified = await verifyAssetBackup(backupClient, config, manifestKey);
  return {
    manifestKey,
    manifestSha256,
    manifest,
    verifiedObjects: verified.verifiedObjects,
  };
}

export async function verifyAssetBackup(
  backupClient: AssetObjectClient,
  config: AssetBackupConfig,
  manifestKey?: string,
): Promise<{
  manifestKey: string;
  manifest: AssetBackupManifest;
  verifiedObjects: number;
}> {
  const loaded = await loadVerifiedAssetBackup(
    backupClient,
    config,
    manifestKey,
  );
  return {
    manifestKey: loaded.manifestKey,
    manifest: loaded.manifest,
    verifiedObjects: loaded.manifest.entries.length,
  };
}

export async function restoreGarageAssets(
  assetClient: AssetObjectClient,
  backupClient: AssetObjectClient,
  config: AssetBackupConfig,
  manifestKey?: string,
): Promise<AssetRestoreResult> {
  const loaded = await loadVerifiedAssetBackup(
    backupClient,
    config,
    manifestKey,
  );
  const expectedKeys = new Set(
    loaded.manifest.entries.map((entry) => entry.key),
  );

  const currentAssets = await assetClient.listObjects({
    bucket: config.asset.bucket,
  });
  const currentKeys = new Set(currentAssets.map((item) => item.key));
  const existingOrphans = [...currentKeys]
    .filter((key) => !expectedKeys.has(key))
    .sort();
  if (existingOrphans.length > 0) {
    throw new AssetBackupError(
      `Target asset bucket contains orphan object(s): ${existingOrphans.join(', ')}`,
    );
  }

  for (const entry of loaded.manifest.entries) {
    const object = loaded.objects.get(entry.backupKey);
    if (!object) {
      throw new AssetBackupError(
        `Missing verified backup object for ${entry.key}`,
      );
    }
    if (computeAssetSha256(object.body) !== entry.sha256) {
      throw new AssetBackupError(
        `Checksum mismatch before restoring ${entry.key}`,
      );
    }
    await assetClient.putObject({
      bucket: config.asset.bucket,
      key: entry.key,
      body: object.body,
      contentType: entry.contentType || object.contentType,
      metadata: entry.metadata,
    });
  }

  const restoredList = await assetClient.listObjects({
    bucket: config.asset.bucket,
  });
  const restoredByKey = new Map(
    restoredList.map((item) => [item.key, item.size]),
  );
  const missing = [...expectedKeys].filter((key) => !restoredByKey.has(key));
  if (missing.length > 0) {
    throw new AssetBackupError(
      `Restored asset bucket is missing object(s): ${missing.sort().join(', ')}`,
    );
  }
  const orphan = [...restoredByKey.keys()]
    .filter((key) => !expectedKeys.has(key))
    .sort();
  if (orphan.length > 0) {
    throw new AssetBackupError(
      `Restored asset bucket contains orphan object(s): ${orphan.join(', ')}`,
    );
  }
  for (const entry of loaded.manifest.entries) {
    if (restoredByKey.get(entry.key) !== entry.size) {
      throw new AssetBackupError(
        `Restored asset size mismatch for ${entry.key}`,
      );
    }
    const fetched = await assetClient.getObject({
      bucket: config.asset.bucket,
      key: entry.key,
    });
    if (computeAssetSha256(fetched.body) !== entry.sha256) {
      throw new AssetBackupError(
        `Restored asset checksum mismatch for ${entry.key}`,
      );
    }
  }

  return {
    manifestKey: loaded.manifestKey,
    manifest: loaded.manifest,
    restoredObjects: loaded.manifest.entries.length,
    verifiedObjects: loaded.manifest.entries.length,
  };
}

export function createAwsAssetObjectClient(
  config: AssetStoreConfig,
): AssetObjectClient {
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
    async listObjects({ bucket, prefix }) {
      const collected: AssetObjectSummary[] = [];
      let continuationToken: string | undefined;
      do {
        const response = await s3.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          }),
        );
        for (const item of response.Contents ?? []) {
          if (item.Key !== undefined) {
            collected.push({ key: item.Key, size: item.Size ?? 0 });
          }
        }
        continuationToken = response.IsTruncated
          ? response.NextContinuationToken
          : undefined;
      } while (continuationToken);
      return collected;
    },
    async getObject({ bucket, key }) {
      const response = await s3.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
      );
      if (!response.Body) {
        throw new AssetBackupError(`Empty response body for asset ${key}`);
      }
      const body = await response.Body.transformToByteArray();
      const metadata: Record<string, string> = {};
      for (const [metaKey, metaValue] of Object.entries(
        response.Metadata ?? {},
      )) {
        metadata[metaKey.toLowerCase()] = metaValue;
      }
      return {
        body,
        contentType: response.ContentType || 'application/octet-stream',
        metadata,
      };
    },
    async putObject({ bucket, key, body, contentType, metadata }) {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          Metadata: metadata,
        }),
      );
    },
  };
}

function parseFlag(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value) throw new AssetBackupError(`${flag} requires a value`);
  return value;
}

function parseEnvironmentFlag(args: string[]): AssetBackupEnvironment {
  const value = parseFlag(args, '--env');
  if (value === 'staging' || value === 'production') return value;
  throw new AssetBackupError('--env must be "staging" or "production"');
}

async function runCli(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (!command) {
    throw new AssetBackupError(
      'Usage: backup-garage-assets.ts <backup|verify|restore> --env staging|production [--manifest-key <key>]',
    );
  }
  if (command !== 'backup' && command !== 'verify' && command !== 'restore') {
    throw new AssetBackupError(`Unknown command: ${command}`);
  }
  const environment = parseEnvironmentFlag(args);
  const manifestKey = parseFlag(args, '--manifest-key');
  const config = resolveAssetBackupConfig(environment, process.env);
  const backupClient = createAwsAssetObjectClient(config.backup);

  if (command === 'backup') {
    const assetClient = createAwsAssetObjectClient(config.asset);
    const result = await backupGarageAssets(assetClient, backupClient, config);
    console.log(
      JSON.stringify({
        status: 'ok',
        command,
        environment,
        manifestKey: result.manifestKey,
        manifestSha256: result.manifestSha256,
        objectCount: result.manifest.objectCount,
        totalBytes: result.manifest.totalBytes,
        verifiedObjects: result.verifiedObjects,
      }),
    );
    return;
  }

  if (command === 'verify') {
    const result = await verifyAssetBackup(backupClient, config, manifestKey);
    console.log(
      JSON.stringify({
        status: 'ok',
        command,
        environment,
        manifestKey: result.manifestKey,
        objectCount: result.manifest.objectCount,
        totalBytes: result.manifest.totalBytes,
        verifiedObjects: result.verifiedObjects,
      }),
    );
    return;
  }

  const assetClient = createAwsAssetObjectClient(config.asset);
  const result = await restoreGarageAssets(
    assetClient,
    backupClient,
    config,
    manifestKey,
  );
  console.log(
    JSON.stringify({
      status: 'ok',
      command,
      environment,
      manifestKey: result.manifestKey,
      restoredObjects: result.restoredObjects,
      verifiedObjects: result.verifiedObjects,
    }),
  );
}

if (import.meta.main) {
  runCli().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
