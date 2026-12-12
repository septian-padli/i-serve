import { z } from 'zod';

const serverEnvironmentSchema = z.object({
  DATABASE_URL: z.url().refine((value) => {
    return (
      URL.canParse(value) &&
      ['postgres:', 'postgresql:'].includes(new URL(value).protocol)
    );
  }, 'DATABASE_URL must use PostgreSQL'),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url().refine((value) => {
    return (
      URL.canParse(value) &&
      ['http:', 'https:'].includes(new URL(value).protocol)
    );
  }, 'BETTER_AUTH_URL must use HTTP or HTTPS'),
});

export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;

export function getServerEnvironment(): ServerEnvironment {
  const result = serverEnvironmentSchema.safeParse(process.env);
  if (!result.success) {
    const keys = [
      ...new Set(result.error.issues.map((issue) => issue.path[0])),
    ];
    throw new Error(`Invalid server configuration: ${keys.join(', ')}`);
  }
  return result.data;
}

const assetStorageEnvironmentSchema = z.discriminatedUnion('driver', [
  z.object({ driver: z.literal('mock') }),
  z.object({
    driver: z.literal('s3'),
    endpoint: z.url().refine((value) => {
      return (
        URL.canParse(value) &&
        ['http:', 'https:'].includes(new URL(value).protocol)
      );
    }, 'S3_ENDPOINT must use HTTP or HTTPS'),
    region: z.string().min(1),
    bucket: z.string().min(1),
    accessKeyId: z.string().min(1),
    secretAccessKey: z.string().min(1),
    forcePathStyle: z.boolean(),
  }),
]);

export type AssetStorageEnvironment = z.infer<
  typeof assetStorageEnvironmentSchema
>;

/** Selects the persistent asset backend. Tests and CI default to the mock. */
export function getAssetStorageEnvironment(): AssetStorageEnvironment {
  const driver = process.env.ASSET_STORAGE_DRIVER?.trim() || 'mock';
  if (driver === 'mock') return { driver: 'mock' };
  if (driver !== 's3') {
    throw new Error(
      `Invalid ASSET_STORAGE_DRIVER: expected "mock" or "s3", received "${driver}"`,
    );
  }

  const forcePathStyle = process.env.S3_FORCE_PATH_STYLE?.trim() !== 'false';
  const result = assetStorageEnvironmentSchema.safeParse({
    driver: 's3',
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? 'garage',
    bucket: process.env.S3_BUCKET,
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    forcePathStyle,
  });
  if (!result.success) {
    const keys = [
      ...new Set(result.error.issues.map((issue) => issue.path[0])),
    ];
    throw new Error(`Invalid S3 storage configuration: ${keys.join(', ')}`);
  }
  return result.data;
}
