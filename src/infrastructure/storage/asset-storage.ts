export interface ReservedUpload {
  uploadUrl: string;
  expiresAt: Date;
  method: 'PUT';
  requiredHeaders: Array<{ name: string; value: string }>;
}

export interface StoredObjectVerification {
  exists: boolean;
  byteSize: number | null;
  sha256: string | null;
  contentType: string | null;
}

export interface AccessUrlResult {
  url: string;
  expiresAt: Date;
  contentType: string;
}

export interface StoredAssetObject {
  objectKey: string;
  bytes: Uint8Array;
  contentType: string;
  sha256: string;
}

/**
 * Storage boundary for persistent learning assets (images, materials,
 * reviewed TTS audio). Implementations swap cleanly once Cloudflare R2
 * credentials (`O-11`) are ratified.
 */
export interface AssetStoragePort {
  reserveUpload(input: {
    assetId: string;
    objectKey: string;
    contentType: string;
    byteSize: number;
    sha256: string;
  }): Promise<ReservedUpload>;

  storeUploadedBytes(input: {
    objectKey: string;
    bytes: Uint8Array;
    contentType: string;
  }): Promise<{ byteSize: number; sha256: string }>;

  verifyObject(objectKey: string): Promise<StoredObjectVerification>;

  putGeneratedObject(input: {
    objectKey: string;
    bytes: Uint8Array;
    contentType: string;
  }): Promise<{ byteSize: number; sha256: string }>;

  createAccessUrl(input: {
    assetId: string;
    objectKey: string;
    contentType: string;
  }): Promise<AccessUrlResult>;

  getStoredObject(objectKey: string): Promise<StoredAssetObject | null>;

  deleteObject(objectKey: string): Promise<void>;
}
