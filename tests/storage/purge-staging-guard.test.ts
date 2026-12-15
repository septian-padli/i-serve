import { describe, expect, test } from 'bun:test';
import {
  StoragePurgeRefused,
  assertStagingPurgeEnvironment,
  purgeStagingBucket,
  type StagingBucketClient,
} from '../../scripts/storage/purge-staging-bucket';

const STAGING_ENV = {
  NODE_ENV: 'production',
  ISERVE_STAGING_STORAGE_PURGE: '1',
  DATABASE_URL: 'postgres://iserve_staging:secret@db:5432/iserve_staging',
} satisfies NodeJS.ProcessEnv;

describe('assertStagingPurgeEnvironment', () => {
  test('accepts the explicit staging opt-in target', () => {
    expect(() => assertStagingPurgeEnvironment(STAGING_ENV)).not.toThrow();
  });

  test('requires NODE_ENV=production', () => {
    expect(() =>
      assertStagingPurgeEnvironment({
        ...STAGING_ENV,
        NODE_ENV: 'development',
      }),
    ).toThrow(StoragePurgeRefused);
  });

  test('requires the explicit purge opt-in', () => {
    expect(() =>
      assertStagingPurgeEnvironment({
        ...STAGING_ENV,
        ISERVE_STAGING_STORAGE_PURGE: undefined,
      }),
    ).toThrow(/ISERVE_STAGING_STORAGE_PURGE=1/);
  });

  test.each([
    [
      'production database',
      'postgres://iserve_prod:secret@db:5432/iserve_prod',
    ],
    [
      'non-Compose host',
      'postgres://iserve_staging:secret@localhost:5432/iserve_staging',
    ],
    ['wrong port', 'postgres://iserve_staging:secret@db:5433/iserve_staging'],
    ['non-PostgreSQL URL', 'https://db/iserve_staging'],
    ['invalid URL', 'not a url'],
  ])('rejects the %s target', (_label, databaseUrl) => {
    expect(() =>
      assertStagingPurgeEnvironment({
        ...STAGING_ENV,
        DATABASE_URL: databaseUrl,
      }),
    ).toThrow(StoragePurgeRefused);
  });
});

describe('purgeStagingBucket', () => {
  test('walks every page until the provider stops paginating', async () => {
    const listed: Array<string | undefined> = [];
    const deleted: string[] = [];
    const client: StagingBucketClient = {
      async listPage(token) {
        listed.push(token);
        if (token === undefined) {
          return { keys: ['a', 'b'], nextContinuationToken: 'page-2' };
        }
        return { keys: ['c'] };
      },
      async deleteKey(key) {
        deleted.push(key);
      },
    };

    await expect(purgeStagingBucket(client)).resolves.toBe(3);
    expect(listed).toEqual([undefined, 'page-2']);
    expect(deleted).toEqual(['a', 'b', 'c']);
  });

  test('stops on an empty final page', async () => {
    const client: StagingBucketClient = {
      async listPage() {
        return { keys: [] };
      },
      async deleteKey() {
        throw new Error('nothing to delete');
      },
    };

    await expect(purgeStagingBucket(client)).resolves.toBe(0);
  });
});
