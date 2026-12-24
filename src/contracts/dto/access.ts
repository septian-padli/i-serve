import { z } from 'zod';
import { userSlugSchema } from './profile';
import { sessionSlugSchema, slugSchema, uuidV7Schema } from './session';

/**
 * Canonical source: urn:iserve:contract:1:AccessSnapshot
 * Minimal read-only access/version validation response for cached restricted
 * resources. Returns only opacity-preserving availability and opaque revision
 * tokens for identifiers explicitly requested by the caller; never content
 * metadata or resource existence beyond the requested identifiers.
 */
export const ACCESS_SNAPSHOT_SOURCE_ID = 'urn:iserve:contract:1:AccessSnapshot';

const revisionSchema = z.string().min(1).max(128);

export const accessUnitSchema = z.strictObject({
  slug: slugSchema,
  available: z.boolean(),
  revision: revisionSchema.nullable(),
});
export const accessScenarioSchema = z.strictObject({
  unitSlug: slugSchema,
  slug: slugSchema,
  available: z.boolean(),
  revision: revisionSchema.nullable(),
});
export const accessBannerSchema = z.strictObject({
  id: uuidV7Schema,
  available: z.boolean(),
});
export const accessResultSchema = z.strictObject({
  sessionSlug: sessionSlugSchema,
  available: z.boolean(),
  finalized: z.boolean(),
  revision: revisionSchema.nullable(),
});
export const accessCatalogSchema = z.strictObject({
  revision: revisionSchema,
});
export const accessSnapshotSchema = z.strictObject({
  scope: z.strictObject({
    profileSlug: userSlugSchema,
    role: z.enum(['student', 'lecturer']),
  }),
  units: z.array(accessUnitSchema).max(20),
  scenarios: z.array(accessScenarioSchema).max(20),
  banners: z.array(accessBannerSchema).max(20),
  results: z.array(accessResultSchema).max(20),
  catalog: accessCatalogSchema.optional(),
});

export type AccessUnit = z.infer<typeof accessUnitSchema>;
export type AccessScenario = z.infer<typeof accessScenarioSchema>;
export type AccessBanner = z.infer<typeof accessBannerSchema>;
export type AccessResult = z.infer<typeof accessResultSchema>;
export type AccessCatalog = z.infer<typeof accessCatalogSchema>;
export type AccessSnapshot = z.infer<typeof accessSnapshotSchema>;
