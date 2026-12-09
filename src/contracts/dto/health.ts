import { z } from 'zod';

/** Canonical source: urn:iserve:contract:1:Health (docs/contracts/schemas/operations/Health.schema.json). */
export const HEALTH_SOURCE_ID = 'urn:iserve:contract:1:Health';

export const healthSchema = z.strictObject({
  status: z.enum(['ok', 'unavailable']),
});

export type Health = z.infer<typeof healthSchema>;
