import { z } from 'zod';
import { TIME_ZONES } from '../../lib/time-zone';
import { dateTime, email, uri } from '../formats';
import { offsetMetaSchema } from './learning';

/** Canonical source: urn:iserve:contract:1:Profile (docs/contracts/schemas/identity/Profile.schema.json). */
export const PROFILE_SOURCE_ID = 'urn:iserve:contract:1:Profile';

/** Canonical source: urn:iserve:contract:1:ProfilePatch (docs/contracts/schemas/identity/ProfilePatch.schema.json). */
export const PROFILE_PATCH_SOURCE_ID = 'urn:iserve:contract:1:ProfilePatch';

/** Canonical source: urn:iserve:contract:1:AccountStatusPatch (docs/contracts/schemas/identity/AccountStatusPatch.schema.json). */
export const ACCOUNT_STATUS_PATCH_SOURCE_ID =
  'urn:iserve:contract:1:AccountStatusPatch';

/** Canonical source: urn:iserve:contract:1:UserPage (docs/contracts/schemas/identity/UserPage.schema.json). */
export const USER_PAGE_SOURCE_ID = 'urn:iserve:contract:1:UserPage';

export const userSlugSchema = z.string().regex(/^usr-[A-Za-z0-9_-]{22,}$/);

export const profileSchema = z.strictObject({
  slug: userSlugSchema,
  name: z.string().min(1),
  email: email(),
  image: uri().nullable(),
  role: z.enum(['student', 'lecturer']),
  status: z.enum(['active', 'inactive']),
  preferredLocale: z.enum(['en', 'id']).nullable(),
  preferredTheme: z.enum(['dark', 'light']),
  preferredTimeZone: z.enum(TIME_ZONES),
  createdAt: dateTime(),
  updatedAt: dateTime(),
});

export type Profile = z.infer<typeof profileSchema>;

export const profilePatchSchema = z
  .strictObject({
    name: z.string().min(1).optional(),
    preferredLocale: z.enum(['en', 'id']).nullable().optional(),
    preferredTheme: z.enum(['dark', 'light']).optional(),
    preferredTimeZone: z.enum(TIME_ZONES).optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.preferredLocale !== undefined ||
      value.preferredTheme !== undefined ||
      value.preferredTimeZone !== undefined,
    { message: 'At least one profile field must be provided' },
  );

export type ProfilePatch = z.infer<typeof profilePatchSchema>;

export const accountStatusPatchSchema = z.strictObject({
  status: z.enum(['active', 'inactive']),
});

export type AccountStatusPatch = z.infer<typeof accountStatusPatchSchema>;

export const userPageSchema = z.strictObject({
  items: z.array(profileSchema),
  pagination: offsetMetaSchema,
});

export type UserPage = z.infer<typeof userPageSchema>;
