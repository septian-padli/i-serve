import { createHash } from 'node:crypto';
import type {
  AccessUrlResult,
  AssetStoragePort,
  ReservedUpload,
  StoredAssetObject,
  StoredObjectVerification,
} from './asset-storage';

const GLOBAL_STORE_KEY = '__iserve_local_mock_asset_storage__';

function getBackingMap(): Map<string, StoredAssetObject> {
  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_STORE_KEY] instanceof Map)) {
    g[GLOBAL_STORE_KEY] = new Map<string, StoredAssetObject>();
  }
  return g[GLOBAL_STORE_KEY] as Map<string, StoredAssetObject>;
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function baseUrl(): string {
  return process.env.BETTER_AUTH_URL ?? 'http://localhost:3000';
}

/**
 * Deterministic in-process mock implementation of `AssetStoragePort` used until
 * Cloudflare R2 credentials and bucket policies (`O-11`) are approved.
 */
export class LocalMockAssetStorage implements AssetStoragePort {
  private readonly objects = getBackingMap();

  async reserveUpload(input: {
    assetId: string;
    objectKey: string;
    contentType: string;
    byteSize: number;
    sha256: string;
  }): Promise<ReservedUpload> {
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    return {
      uploadUrl: `${baseUrl()}/api/v1/assets/${input.assetId}/mock-upload`,
      expiresAt,
      method: 'PUT',
      requiredHeaders: [
        { name: 'content-type', value: input.contentType },
        { name: 'x-amz-checksum-sha256', value: input.sha256 },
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
    this.objects.set(input.objectKey, {
      objectKey: input.objectKey,
      bytes: copy,
      contentType: input.contentType,
      sha256,
    });
    return { byteSize: copy.byteLength, sha256 };
  }

  async verifyObject(objectKey: string): Promise<StoredObjectVerification> {
    const found = this.objects.get(objectKey);
    if (!found) {
      return {
        exists: false,
        byteSize: null,
        sha256: null,
        contentType: null,
      };
    }
    return {
      exists: true,
      byteSize: found.bytes.byteLength,
      sha256: found.sha256,
      contentType: found.contentType,
    };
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
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    return {
      url: `${baseUrl()}/api/v1/assets/${input.assetId}/mock-content?expires=${expiresAt.getTime()}`,
      expiresAt,
      contentType: input.contentType,
    };
  }

  async getStoredObject(objectKey: string): Promise<StoredAssetObject | null> {
    return this.objects.get(objectKey) ?? null;
  }

  async deleteObject(objectKey: string): Promise<void> {
    this.objects.delete(objectKey);
  }
}

let defaultStorage: AssetStoragePort | null = null;

export function getAssetStorage(): AssetStoragePort {
  defaultStorage ??= new LocalMockAssetStorage();
  return defaultStorage;
}
