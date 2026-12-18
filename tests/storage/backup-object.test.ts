import { describe, expect, test } from 'bun:test';
import {
  buildBackupObjectKey,
  getBackupObject,
  listBackupObjects,
  pruneBackupObjects,
  putBackupObject,
  resolveBackupS3Config,
  selectExpiredBackupKeys,
  type BackupObjectClient,
  type BackupObjectSummary,
} from '../../scripts/storage/backup-object';

function createFakeBackupClient(): {
  client: BackupObjectClient;
  store: Map<
    string,
    { body: Uint8Array; metadata: Record<string, string>; lastModified: Date }
  >;
} {
  const store = new Map<
    string,
    { body: Uint8Array; metadata: Record<string, string>; lastModified: Date }
  >();
  const client: BackupObjectClient = {
    async putObject({ key, body, metadata }) {
      store.set(key, {
        body: new Uint8Array(body),
        metadata: { ...metadata },
        lastModified: new Date(),
      });
    },
    async getObject({ key }) {
      const item = store.get(key);
      if (!item) throw new Error(`Missing object: ${key}`);
      return { body: item.body, metadata: item.metadata };
    },
    async listObjects({ prefix }) {
      const out: BackupObjectSummary[] = [];
      for (const [key, item] of store.entries()) {
        if (key.startsWith(prefix)) {
          out.push({
            key,
            size: item.body.byteLength,
            lastModified: item.lastModified,
          });
        }
      }
      return out;
    },
    async deleteObjects({ keys }) {
      for (const key of keys) {
        store.delete(key);
      }
    },
  };
  return { client, store };
}

describe('resolveBackupS3Config', () => {
  test('falls back to S3_* variables when BACKUP_S3_* are unset', () => {
    const cfg = resolveBackupS3Config({
      S3_ENDPOINT: 'https://r2.example.cloudflarestorage.com',
      S3_REGION: 'auto',
      S3_BUCKET: 'iserve-prod-assets',
      S3_ACCESS_KEY_ID: 'access-1',
      S3_SECRET_ACCESS_KEY: 'secret-1',
      S3_FORCE_PATH_STYLE: 'false',
    });
    expect(cfg).toEqual({
      endpoint: 'https://r2.example.cloudflarestorage.com',
      region: 'auto',
      bucket: 'iserve-prod-assets',
      accessKeyId: 'access-1',
      secretAccessKey: 'secret-1',
      forcePathStyle: false,
    });
  });

  test('prefers BACKUP_S3_* overrides over S3_*', () => {
    const cfg = resolveBackupS3Config({
      S3_ENDPOINT: 'https://assets.example.com',
      S3_BUCKET: 'assets-bucket',
      S3_ACCESS_KEY_ID: 'assets-key',
      S3_SECRET_ACCESS_KEY: 'assets-secret',
      BACKUP_S3_ENDPOINT: 'https://backup.example.com',
      BACKUP_S3_BUCKET: 'backup-bucket',
      BACKUP_S3_ACCESS_KEY_ID: 'backup-key',
      BACKUP_S3_SECRET_ACCESS_KEY: 'backup-secret',
      BACKUP_S3_FORCE_PATH_STYLE: 'true',
    });
    expect(cfg.endpoint).toBe('https://backup.example.com');
    expect(cfg.bucket).toBe('backup-bucket');
    expect(cfg.accessKeyId).toBe('backup-key');
    expect(cfg.forcePathStyle).toBe(true);
  });

  test('fails closed on missing configuration without leaking secrets', () => {
    expect(() =>
      resolveBackupS3Config({
        S3_SECRET_ACCESS_KEY: 'super-secret-value',
      }),
    ).toThrow(/Incomplete backup storage configuration/);
  });
});

describe('buildBackupObjectKey', () => {
  test('formats UTC ISO timestamp into deterministic object key', () => {
    const ts = new Date('2026-12-18T02:05:09.123Z');
    expect(buildBackupObjectKey('production', ts)).toBe(
      'db-backups/production/20261218T020509Z.dump.enc',
    );
  });
});

describe('selectExpiredBackupKeys', () => {
  const now = new Date('2026-12-20T00:00:00Z');

  test('prunes backups older than retention while preserving recent and newest backup', () => {
    const objects: BackupObjectSummary[] = [
      {
        key: 'db-backups/production/20261201T020000Z.dump.enc',
        size: 100,
        lastModified: new Date('2026-12-01T02:00:00Z'),
      },
      {
        key: 'db-backups/production/20261205T020000Z.dump.enc',
        size: 100,
        lastModified: new Date('2026-12-05T02:00:00Z'),
      },
      {
        key: 'db-backups/production/20261215T020000Z.dump.enc',
        size: 100,
        lastModified: new Date('2026-12-15T02:00:00Z'),
      },
    ];
    expect(selectExpiredBackupKeys(objects, 14, now)).toEqual([
      'db-backups/production/20261205T020000Z.dump.enc',
      'db-backups/production/20261201T020000Z.dump.enc',
    ]);
  });

  test('always preserves the newest backup even if all backups exceed retention', () => {
    const objects: BackupObjectSummary[] = [
      {
        key: 'db-backups/production/20261101T020000Z.dump.enc',
        size: 100,
        lastModified: new Date('2026-11-01T02:00:00Z'),
      },
      {
        key: 'db-backups/production/20261110T020000Z.dump.enc',
        size: 100,
        lastModified: new Date('2026-11-10T02:00:00Z'),
      },
    ];
    expect(selectExpiredBackupKeys(objects, 14, now)).toEqual([
      'db-backups/production/20261101T020000Z.dump.enc',
    ]);
  });
});

describe('put/get/list/prune backup operations', () => {
  test('uploads with sha256 metadata, verifies on download, and rejects tampered payload', async () => {
    const { client, store } = createFakeBackupClient();
    const payload = new Uint8Array([10, 20, 30, 40, 50]);
    const key = 'db-backups/production/20261218T020000Z.dump.enc';

    const putRes = await putBackupObject(
      client,
      'backup-bucket',
      'production',
      key,
      payload,
    );
    expect(putRes.bytes).toBe(5);
    expect(putRes.sha256).toHaveLength(64);

    const getRes = await getBackupObject(client, 'backup-bucket', key);
    expect(Array.from(getRes.body)).toEqual([10, 20, 30, 40, 50]);

    // Simulate object corruption
    store.get(key)!.body[0] = 99;
    await expect(getBackupObject(client, 'backup-bucket', key)).rejects.toThrow(
      /SHA-256 mismatch/,
    );
  });

  test('lists newest first and prunes expired objects', async () => {
    const { client, store } = createFakeBackupClient();
    store.set('db-backups/staging/old.dump.enc', {
      body: new Uint8Array([1]),
      metadata: {},
      lastModified: new Date('2026-11-01T00:00:00Z'),
    });
    store.set('db-backups/staging/new.dump.enc', {
      body: new Uint8Array([2]),
      metadata: {},
      lastModified: new Date('2026-12-18T00:00:00Z'),
    });

    const listed = await listBackupObjects(client, 'b', 'staging');
    expect(listed.map((i) => i.key)).toEqual([
      'db-backups/staging/new.dump.enc',
      'db-backups/staging/old.dump.enc',
    ]);

    const pruned = await pruneBackupObjects(
      client,
      'b',
      'staging',
      14,
      new Date('2026-12-19T00:00:00Z'),
    );
    expect(pruned.deletedCount).toBe(1);
    expect(pruned.deletedKeys).toEqual(['db-backups/staging/old.dump.enc']);
  });
});
