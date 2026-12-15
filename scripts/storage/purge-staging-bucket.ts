import {
  DeleteObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { getAssetStorageEnvironment } from '../../src/infrastructure/config/env';

/**
 * Removes every object from the staging asset bucket.
 *
 * A staging database reset deletes all asset rows, so every remaining object is
 * unreferenced. Production storage is protected by two independent guards: the
 * database target must be the staging database (`db:5432/iserve_staging`) and
 * the caller must opt in explicitly with `ISERVE_STAGING_STORAGE_PURGE=1`.
 * Deletion is paginated because ListObjectsV2 returns at most 1000 keys per
 * page; the loop continues until the provider stops issuing a continuation
 * token.
 */
const PAGE_SIZE = 1_000;

export class StoragePurgeRefused extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'StoragePurgeRefused';
  }
}

export function assertStagingPurgeEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): void {
  if (environment.NODE_ENV !== 'production') {
    throw new StoragePurgeRefused('NODE_ENV must be production');
  }
  if (environment.ISERVE_STAGING_STORAGE_PURGE !== '1') {
    throw new StoragePurgeRefused('ISERVE_STAGING_STORAGE_PURGE=1 is required');
  }
  let target: URL;
  try {
    target = new URL(environment.DATABASE_URL ?? '');
  } catch {
    throw new StoragePurgeRefused('DATABASE_URL is not a valid URL');
  }
  if (target.protocol !== 'postgres:' && target.protocol !== 'postgresql:') {
    throw new StoragePurgeRefused('DATABASE_URL must use PostgreSQL');
  }
  if (
    target.hostname !== 'db' ||
    target.port !== '5432' ||
    target.pathname !== '/iserve_staging'
  ) {
    throw new StoragePurgeRefused(
      'database target is not db:5432/iserve_staging',
    );
  }
}

export interface StagingBucketPage {
  keys: string[];
  nextContinuationToken?: string;
}

export interface StagingBucketClient {
  listPage(continuationToken?: string): Promise<StagingBucketPage>;
  deleteKey(key: string): Promise<void>;
}

/** Deletes every listed object and returns the number of deleted keys. */
export async function purgeStagingBucket(
  client: StagingBucketClient,
): Promise<number> {
  let deleted = 0;
  let continuationToken: string | undefined;
  do {
    const page = await client.listPage(continuationToken);
    for (const key of page.keys) {
      await client.deleteKey(key);
      deleted += 1;
    }
    continuationToken = page.nextContinuationToken;
  } while (continuationToken);
  return deleted;
}

function createClient(
  environment: Extract<
    ReturnType<typeof getAssetStorageEnvironment>,
    { driver: 's3' }
  >,
): StagingBucketClient {
  const client = new S3Client({
    endpoint: environment.endpoint,
    region: environment.region,
    forcePathStyle: environment.forcePathStyle,
    credentials: {
      accessKeyId: environment.accessKeyId,
      secretAccessKey: environment.secretAccessKey,
    },
  });
  return {
    async listPage(continuationToken) {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: environment.bucket,
          MaxKeys: PAGE_SIZE,
          ContinuationToken: continuationToken,
        }),
      );
      return {
        keys: (page.Contents ?? [])
          .map((object) => object.Key)
          .filter((key): key is string => Boolean(key)),
        nextContinuationToken: page.IsTruncated
          ? page.NextContinuationToken
          : undefined,
      };
    },
    async deleteKey(key) {
      await client.send(
        new DeleteObjectCommand({ Bucket: environment.bucket, Key: key }),
      );
    },
  };
}

async function main(): Promise<void> {
  assertStagingPurgeEnvironment();
  const environment = getAssetStorageEnvironment();
  if (environment.driver !== 's3') {
    throw new StoragePurgeRefused('ASSET_STORAGE_DRIVER must be s3');
  }
  const deleted = await purgeStagingBucket(createClient(environment));
  console.log(`Purged ${deleted} object(s) from ${environment.bucket}`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      error instanceof StoragePurgeRefused
        ? `Storage purge refused: ${message}`
        : `Storage purge failed: ${message}`,
    );
    process.exit(1);
  }
}
