import { describe, expect, test } from 'bun:test';
import {
  AssetBackupError,
  backupGarageAssets,
  buildAssetBackupPrefix,
  computeAssetSha256,
  parseAssetBackupManifest,
  resolveAssetBackupConfig,
  restoreGarageAssets,
  verifyAssetBackup,
  type AssetBackupConfig,
  type AssetObjectClient,
  type AssetObjectSummary,
} from '../../scripts/storage/backup-garage-assets';

interface StoredAsset {
  body: Uint8Array;
  contentType: string;
  metadata: Record<string, string>;
}

function createMemoryClient(initial: Record<string, StoredAsset> = {}): {
  client: AssetObjectClient;
  store: Map<string, StoredAsset>;
} {
  const store = new Map<string, StoredAsset>();
  for (const [key, value] of Object.entries(initial)) {
    store.set(key, {
      body: new Uint8Array(value.body),
      contentType: value.contentType,
      metadata: { ...value.metadata },
    });
  }
  const client: AssetObjectClient = {
    async listObjects({ prefix }): Promise<AssetObjectSummary[]> {
      return [...store.entries()]
        .filter(([key]) => (prefix ? key.startsWith(prefix) : true))
        .map(([key, value]) => ({ key, size: value.body.byteLength }))
        .sort((a, b) => a.key.localeCompare(b.key));
    },
    async getObject({ key }) {
      const value = store.get(key);
      if (!value) {
        throw new Error(`NoSuchKey: ${key}`);
      }
      return {
        body: new Uint8Array(value.body),
        contentType: value.contentType,
        metadata: { ...value.metadata },
      };
    },
    async putObject({ key, body, contentType, metadata }) {
      store.set(key, {
        body: new Uint8Array(body),
        contentType,
        metadata: { ...metadata },
      });
    },
  };
  return { client, store };
}

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

const STAGING_ENV: Record<string, string> = {
  ASSET_STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'http://garage:3900',
  S3_REGION: 'garage',
  S3_BUCKET: 'iserve-staging-assets',
  S3_ACCESS_KEY_ID: 'asset-access',
  S3_SECRET_ACCESS_KEY: 'asset-secret',
  S3_FORCE_PATH_STYLE: 'true',
  BACKUP_S3_ENDPOINT: 'https://backup.example.test',
  BACKUP_S3_REGION: 'auto',
  BACKUP_S3_BUCKET: 'iserve-staging-backups',
  BACKUP_S3_ACCESS_KEY_ID: 'backup-access',
  BACKUP_S3_SECRET_ACCESS_KEY: 'backup-secret',
  BACKUP_S3_FORCE_PATH_STYLE: 'false',
};

const FIXED_TIME = new Date('2026-12-25T10:20:30Z');

function stagingConfig(
  env: Record<string, string> = STAGING_ENV,
): AssetBackupConfig {
  return resolveAssetBackupConfig('staging', env);
}

function seedAssets(): Record<string, StoredAsset> {
  return {
    'assets/logo.png': {
      body: bytes('logo-bytes'),
      contentType: 'image/png',
      metadata: { owner: 'brand', cache: 'public' },
    },
    'assets/course/intro.mp3': {
      body: bytes('audio-bytes'),
      contentType: 'audio/mpeg',
      metadata: { chapter: '1' },
    },
    '.iserve/seed-owner.json': {
      body: bytes('{"owner":"staging"}'),
      contentType: 'application/json',
      metadata: { owner: 'seed' },
    },
  };
}

describe('resolveAssetBackupConfig', () => {
  test('accepts a dedicated staging backup target', () => {
    const config = stagingConfig();
    expect(config.environment).toBe('staging');
    expect(config.asset.bucket).toBe('iserve-staging-assets');
    expect(config.backup.bucket).toBe('iserve-staging-backups');
    expect(config.backup.forcePathStyle).toBe(false);
  });

  test('requires ASSET_STORAGE_DRIVER=s3 and explicit BACKUP_S3_* without asset fallback', () => {
    expect(() =>
      stagingConfig({ ...STAGING_ENV, ASSET_STORAGE_DRIVER: 'mock' }),
    ).toThrow(/ASSET_STORAGE_DRIVER must be s3/);
    expect(() =>
      stagingConfig({
        ...STAGING_ENV,
        BACKUP_S3_ENDPOINT: '',
        BACKUP_S3_BUCKET: '',
        BACKUP_S3_ACCESS_KEY_ID: '',
        BACKUP_S3_SECRET_ACCESS_KEY: '',
      }),
    ).toThrow(/BACKUP_S3_ENDPOINT/);
    const withoutBackupEndpoint = { ...STAGING_ENV };
    delete withoutBackupEndpoint.BACKUP_S3_ENDPOINT;
    expect(() => stagingConfig(withoutBackupEndpoint)).toThrow(
      AssetBackupError,
    );
  });

  test('rejects same bucket, same staging endpoint, and opposite-environment bucket names', () => {
    expect(() =>
      stagingConfig({
        ...STAGING_ENV,
        BACKUP_S3_BUCKET: STAGING_ENV.S3_BUCKET,
      }),
    ).toThrow(/bucket must differ/);
    expect(() =>
      stagingConfig({
        ...STAGING_ENV,
        BACKUP_S3_ENDPOINT: `${STAGING_ENV.S3_ENDPOINT}/`,
      }),
    ).toThrow(/endpoint must differ/);
    expect(() =>
      stagingConfig({
        ...STAGING_ENV,
        S3_BUCKET: 'iserve-prod-assets',
      }),
    ).toThrow(/not allowed/);
    expect(() =>
      resolveAssetBackupConfig('production', {
        ...STAGING_ENV,
        S3_BUCKET: 'iserve-prod-assets',
        BACKUP_S3_BUCKET: 'iserve-staging-backups',
      }),
    ).toThrow(/not allowed/);
  });
});

describe('backup, verify, and restore garage assets', () => {
  test('backs up every object including .iserve/seed-owner.json with metadata and checksums', async () => {
    const config = stagingConfig();
    const assets = createMemoryClient(seedAssets());
    const backup = createMemoryClient();
    const result = await backupGarageAssets(
      assets.client,
      backup.client,
      config,
      FIXED_TIME,
    );
    expect(result.manifestKey).toBe(
      'asset-backups/staging/20261225T102030Z/manifest.json',
    );
    expect(result.manifest.objectCount).toBe(3);
    expect(result.verifiedObjects).toBe(3);
    const keys = result.manifest.entries.map((entry) => entry.key).sort();
    expect(keys).toEqual([
      '.iserve/seed-owner.json',
      'assets/course/intro.mp3',
      'assets/logo.png',
    ]);
    for (const entry of result.manifest.entries) {
      const original = assets.store.get(entry.key)!;
      expect(entry.contentType).toBe(original.contentType);
      expect(entry.metadata).toEqual(original.metadata);
      expect(entry.sha256).toBe(computeAssetSha256(original.body));
      expect(entry.size).toBe(original.body.byteLength);
      expect(entry.backupKey).toBe(
        `asset-backups/staging/20261225T102030Z/objects/${entry.sha256}`,
      );
      expect(backup.store.has(entry.backupKey)).toBe(true);
    }
    expect(backup.store.get(result.manifestKey)?.contentType).toBe(
      'application/json',
    );
    const manifest = parseAssetBackupManifest(
      backup.store.get(result.manifestKey)!.body,
    );
    expect(manifest).toEqual(result.manifest);
    expect(buildAssetBackupPrefix('staging', FIXED_TIME)).toBe(
      'asset-backups/staging/20261225T102030Z/',
    );
  });

  test('deduplicates identical object bodies while keeping every manifest entry', async () => {
    const config = stagingConfig();
    const assets = createMemoryClient({
      'assets/a.bin': {
        body: bytes('same-body'),
        contentType: 'application/octet-stream',
        metadata: {},
      },
      'assets/b.bin': {
        body: bytes('same-body'),
        contentType: 'application/octet-stream',
        metadata: { copy: 'true' },
      },
    });
    const backup = createMemoryClient();
    const result = await backupGarageAssets(
      assets.client,
      backup.client,
      config,
      FIXED_TIME,
    );
    expect(result.manifest.objectCount).toBe(2);
    const objectKeys = [...backup.store.keys()].filter((key) =>
      key.includes('/objects/'),
    );
    expect(objectKeys).toHaveLength(1);
  });

  test('restores a verified backup including hidden seed-owner object', async () => {
    const config = stagingConfig();
    const assets = createMemoryClient(seedAssets());
    const backup = createMemoryClient();
    const backedUp = await backupGarageAssets(
      assets.client,
      backup.client,
      config,
      FIXED_TIME,
    );
    const target = createMemoryClient();
    const restored = await restoreGarageAssets(
      target.client,
      backup.client,
      config,
      backedUp.manifestKey,
    );
    expect(restored.restoredObjects).toBe(3);
    expect(restored.verifiedObjects).toBe(3);
    expect([...target.store.keys()].sort()).toEqual(
      [...assets.store.keys()].sort(),
    );
    for (const [key, original] of assets.store.entries()) {
      const restoredAsset = target.store.get(key)!;
      expect(restoredAsset.body).toEqual(original.body);
      expect(restoredAsset.contentType).toBe(original.contentType);
      expect(restoredAsset.metadata).toEqual(original.metadata);
    }
    expect(target.store.has('.iserve/seed-owner.json')).toBe(true);
  });

  test('verify fails on a missing backup object', async () => {
    const config = stagingConfig();
    const assets = createMemoryClient(seedAssets());
    const backup = createMemoryClient();
    const result = await backupGarageAssets(
      assets.client,
      backup.client,
      config,
      FIXED_TIME,
    );
    const objectKey = result.manifest.entries[0].backupKey;
    backup.store.delete(objectKey);
    await expect(
      verifyAssetBackup(backup.client, config, result.manifestKey),
    ).rejects.toThrow(/missing object/);
  });

  test('restore fails on a corrupt backup object without writing target objects', async () => {
    const config = stagingConfig();
    const assets = createMemoryClient(seedAssets());
    const backup = createMemoryClient();
    const result = await backupGarageAssets(
      assets.client,
      backup.client,
      config,
      FIXED_TIME,
    );
    const objectKey = result.manifest.entries[0].backupKey;
    const stored = backup.store.get(objectKey)!;
    stored.body = bytes('corrupted');
    const target = createMemoryClient();
    await expect(
      restoreGarageAssets(
        target.client,
        backup.client,
        config,
        result.manifestKey,
      ),
    ).rejects.toThrow(/checksum mismatch|size mismatch/);
    expect(target.store.size).toBe(0);
  });

  test('verify fails on orphan backup objects and restore fails on orphan target objects', async () => {
    const config = stagingConfig();
    const assets = createMemoryClient(seedAssets());
    const backup = createMemoryClient();
    const result = await backupGarageAssets(
      assets.client,
      backup.client,
      config,
      FIXED_TIME,
    );
    const orphanKey =
      'asset-backups/staging/20261225T102030Z/objects/' + 'f'.repeat(64);
    backup.store.set(orphanKey, {
      body: bytes('orphan'),
      contentType: 'application/octet-stream',
      metadata: {},
    });
    await expect(
      verifyAssetBackup(backup.client, config, result.manifestKey),
    ).rejects.toThrow(/orphan object/);

    const cleanBackup = createMemoryClient();
    const cleanResult = await backupGarageAssets(
      assets.client,
      cleanBackup.client,
      config,
      FIXED_TIME,
    );
    const target = createMemoryClient({
      'assets/unexpected.bin': {
        body: bytes('extra'),
        contentType: 'application/octet-stream',
        metadata: {},
      },
    });
    await expect(
      restoreGarageAssets(
        target.client,
        cleanBackup.client,
        config,
        cleanResult.manifestKey,
      ),
    ).rejects.toThrow(/orphan object/);
    expect(target.store.size).toBe(1);
  });

  test('rejects manifest environment, asset bucket, and cross-environment key reuse', async () => {
    const config = stagingConfig();
    const assets = createMemoryClient(seedAssets());
    const backup = createMemoryClient();
    const result = await backupGarageAssets(
      assets.client,
      backup.client,
      config,
      FIXED_TIME,
    );
    const manifestStored = backup.store.get(result.manifestKey)!;
    const originalManifest = parseAssetBackupManifest(manifestStored.body);

    const tamperedEnv = JSON.stringify({
      ...originalManifest,
      environment: 'production',
    });
    backup.store.set(result.manifestKey, {
      body: bytes(tamperedEnv),
      contentType: 'application/json',
      metadata: {},
    });
    await expect(
      verifyAssetBackup(backup.client, config, result.manifestKey),
    ).rejects.toThrow(/does not belong|environment/);

    backup.store.set(result.manifestKey, {
      body: bytes(
        JSON.stringify({
          ...originalManifest,
          assetBucket: 'iserve-prod-assets',
        }),
      ),
      contentType: 'application/json',
      metadata: {},
    });
    await expect(
      verifyAssetBackup(backup.client, config, result.manifestKey),
    ).rejects.toThrow(/asset bucket/);

    backup.store.set(result.manifestKey, manifestStored);
    const productionKey =
      'asset-backups/production/20261225T102030Z/manifest.json';
    await expect(
      verifyAssetBackup(backup.client, config, productionKey),
    ).rejects.toThrow(/belong/);
  });

  test('latest verification selects only the requested environment prefix', async () => {
    const config = stagingConfig();
    const assets = createMemoryClient(seedAssets());
    const backup = createMemoryClient();
    const result = await backupGarageAssets(
      assets.client,
      backup.client,
      config,
      FIXED_TIME,
    );
    backup.store.set(
      'asset-backups/production/20261226T102030Z/manifest.json',
      {
        body: bytes('{"version":1}'),
        contentType: 'application/json',
        metadata: {},
      },
    );
    const verified = await verifyAssetBackup(backup.client, config);
    expect(verified.manifestKey).toBe(result.manifestKey);
    expect(verified.manifest.objectCount).toBe(3);
  });

  test('manifest parser rejects duplicate keys and inconsistent counts', () => {
    const manifest = {
      version: 1,
      environment: 'staging',
      assetBucket: 'iserve-staging-assets',
      createdAt: FIXED_TIME.toISOString(),
      objectCount: 1,
      totalBytes: 3,
      entries: [
        {
          key: 'assets/a.bin',
          backupKey:
            'asset-backups/staging/20261225T102030Z/objects/' + 'a'.repeat(64),
          size: 3,
          sha256: 'a'.repeat(64),
          contentType: 'application/octet-stream',
          metadata: {},
        },
      ],
    };
    expect(parseAssetBackupManifest(JSON.stringify(manifest)).objectCount).toBe(
      1,
    );
    expect(() =>
      parseAssetBackupManifest(JSON.stringify({ ...manifest, objectCount: 2 })),
    ).toThrow(/counts/);
    expect(() =>
      parseAssetBackupManifest(
        JSON.stringify({
          ...manifest,
          objectCount: 2,
          totalBytes: 6,
          entries: [
            ...manifest.entries,
            {
              ...manifest.entries[0],
              backupKey: manifest.entries[0].backupKey,
            },
          ],
        }),
      ),
    ).toThrow(/duplicated/);
  });
});
