import { z } from 'zod';
import { dateTime, uri } from '../formats';
import { offsetMetaSchema } from './learning';
import { uuidV7Schema } from './session';

const positiveIntStringSchema = z.string().regex(/^[1-9][0-9]*$/);
const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

export const assetKindSchema = z.enum([
  'image',
  'activity_question_audio',
  'vocab_example_audio',
  'other_material',
]);

export const assetStateSchema = z.enum([
  'pending',
  'ready',
  'failed',
  'deleting',
]);

/** Canonical source: urn:iserve:contract:1:Asset (docs/contracts/schemas/learning/Asset.schema.json). */
export const ASSET_SOURCE_ID = 'urn:iserve:contract:1:Asset';

export const assetSchema = z.strictObject({
  assetId: uuidV7Schema,
  kind: assetKindSchema,
  contentType: z.string().min(1),
  byteSize: positiveIntStringSchema.nullable(),
  sha256: sha256Schema.nullable(),
  state: assetStateSchema,
  reviewedAt: dateTime().nullable(),
  createdAt: dateTime(),
  updatedAt: dateTime(),
});

export type Asset = z.infer<typeof assetSchema>;

/** Canonical source: urn:iserve:contract:1:AssetPage (docs/contracts/schemas/learning/AssetPage.schema.json). */
export const ASSET_PAGE_SOURCE_ID = 'urn:iserve:contract:1:AssetPage';

export const assetPageSchema = z.strictObject({
  items: z.array(assetSchema),
  pagination: offsetMetaSchema,
});

export type AssetPage = z.infer<typeof assetPageSchema>;

/** Canonical source: urn:iserve:contract:1:AssetUploadRequest (docs/contracts/schemas/learning/AssetUploadRequest.schema.json). */
export const ASSET_UPLOAD_REQUEST_SOURCE_ID =
  'urn:iserve:contract:1:AssetUploadRequest';

export const assetUploadRequestSchema = z.strictObject({
  kind: z.enum(['image', 'other_material']),
  contentType: z.string().min(1),
  byteSize: positiveIntStringSchema,
  sha256: sha256Schema,
});

export type AssetUploadRequest = z.infer<typeof assetUploadRequestSchema>;

/** Canonical source: urn:iserve:contract:1:AssetUpload (docs/contracts/schemas/learning/AssetUpload.schema.json). */
export const ASSET_UPLOAD_SOURCE_ID = 'urn:iserve:contract:1:AssetUpload';

export const assetUploadSchema = z.strictObject({
  asset: assetSchema,
  uploadUrl: uri(),
  expiresAt: dateTime(),
  method: z.literal('PUT'),
  requiredHeaders: z.array(
    z.strictObject({
      name: z.string().min(1),
      value: z.string(),
    }),
  ),
});

export type AssetUpload = z.infer<typeof assetUploadSchema>;

/** Canonical source: urn:iserve:contract:1:AssetAccess (docs/contracts/schemas/learning/AssetAccess.schema.json). */
export const ASSET_ACCESS_SOURCE_ID = 'urn:iserve:contract:1:AssetAccess';

export const assetAccessSchema = z.strictObject({
  url: uri(),
  expiresAt: dateTime(),
  contentType: z.string().min(1),
});

export type AssetAccess = z.infer<typeof assetAccessSchema>;
