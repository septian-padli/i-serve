import { z } from 'zod';
import { dateTime, email, uri } from '../formats';

/** Canonical source: urn:iserve:contract:1:Profile (docs/contracts/schemas/identity/Profile.schema.json). */
export const PROFILE_SOURCE_ID = 'urn:iserve:contract:1:Profile';

export const userSlugSchema = z.string().regex(/^usr-[A-Za-z0-9_-]{22,}$/);

export const profileSchema = z.strictObject({
  slug: userSlugSchema,
  name: z.string().min(1),
  email: email(),
  image: uri().nullable(),
  role: z.enum(['student', 'lecturer']),
  status: z.enum(['active', 'inactive']),
  preferredLocale: z.enum(['en', 'id']).nullable(),
  createdAt: dateTime(),
  updatedAt: dateTime(),
});

export type Profile = z.infer<typeof profileSchema>;
