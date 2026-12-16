import { createHash } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { AssetStorageEnvironment } from '../config/env';
import type {
  AccessUrlResult,
  AssetStoragePort,
  ReservedUpload,
  StoredAssetObject,
  StoredObjectVerification,
} from './asset-storage';

const ACCESS_URL_TTL_SECONDS = 60 * 60;
const UPLOAD_URL_TTL_SECONDS = 15 * 60;

type S3Environment = Extract<AssetStorageEnvironment, { driver: 's3' }>;

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
function isNotFound(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as {
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    candidate.name === 'NotFound' ||
    candidate.name === 'NoSuchKey' ||
    candidate.$metadata?.httpStatusCode === 404
  );
}

/** S3-compatible storage used by Garage locally and Cloudflare R2 in production. */
export class S3AssetStorage implements AssetStoragePort {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly accessMode: S3Environment['accessMode'];
  constructor(environment: S3Environment) {
    this.bucket = environment.bucket;
    this.accessMode = environment.accessMode;
    this.client = new S3Client({
      endpoint: environment.endpoint,
      region: environment.region,
      forcePathStyle: environment.forcePathStyle,
      credentials: {
        accessKeyId: environment.accessKeyId,
        secretAccessKey: environment.secretAccessKey,
      },
    });
  }

  async reserveUpload(input: {
    assetId: string;
    objectKey: string;
    contentType: string;
    byteSize: number;
    sha256: string;
  }): Promise<ReservedUpload> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: input.objectKey,
      ContentType: input.contentType,
      Metadata: { sha256: input.sha256 },
    });
    const uploadUrl = await getSignedUrl(this.client, command, {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
    });
    return {
      uploadUrl,
      expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1_000),
      method: 'PUT',
      requiredHeaders: [
        { name: 'content-type', value: input.contentType },
        { name: 'x-amz-meta-sha256', value: input.sha256 },
      ],
    };
  }

  async storeUploadedBytes(input: {
    objectKey: string;
    bytes: Uint8Array;
    contentType: string;
  }): Promise<{ byteSize: number; sha256: string }> {
    const copy = new Uint8Array(input.bytes);
    const sha256 = sha256Hex(copy);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.objectKey,
        Body: copy,
        ContentType: input.contentType,
        Metadata: { sha256 },
      }),
    );
    return { byteSize: copy.byteLength, sha256 };
  }

  async verifyObject(objectKey: string): Promise<StoredObjectVerification> {
    try {
      const result = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: objectKey }),
      );
      return {
        exists: true,
        byteSize: result.ContentLength ?? null,
        sha256: result.Metadata?.sha256 ?? null,
        contentType: result.ContentType ?? null,
      };
    } catch (error) {
      if (isNotFound(error)) {
        return {
          exists: false,
          byteSize: null,
          sha256: null,
          contentType: null,
        };
      }
      throw error;
    }
  }

  async putGeneratedObject(input: {
    objectKey: string;
    bytes: Uint8Array;
    contentType: string;
  }): Promise<{ byteSize: number; sha256: string }> {
    return this.storeUploadedBytes(input);
  }

  async createAccessUrl(input: {
    assetId: string;
    objectKey: string;
    contentType: string;
  }): Promise<AccessUrlResult> {
    const expiresAt = new Date(Date.now() + ACCESS_URL_TTL_SECONDS * 1_000);
    if (this.accessMode === 'proxy') {
      return {
        url: `${process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'}/api/v1/assets/${input.assetId}/mock-content?expires=${expiresAt.getTime()}`,
        expiresAt,
        contentType: input.contentType,
      };
    }
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: input.objectKey,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: ACCESS_URL_TTL_SECONDS,
    });
    return {
      url,
      expiresAt,
      contentType: input.contentType,
    };
  }
  async getStoredObject(objectKey: string): Promise<StoredAssetObject | null> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: objectKey }),
      );
      if (!result.Body) return null;
      const bytes = await result.Body.transformToByteArray();
      return {
        objectKey,
        bytes,
        contentType: result.ContentType ?? 'application/octet-stream',
        sha256: result.Metadata?.sha256 ?? sha256Hex(bytes),
      };
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async deleteObject(objectKey: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: objectKey }),
      );
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }
}
