import { z } from 'zod';
import { dateTime, email } from '../formats';
import { offsetMetaSchema } from './learning';
import { profileSchema } from './profile';
import { uuidV7Schema } from './session';

/** Canonical source: urn:iserve:contract:1:Invitation (docs/contracts/schemas/identity/Invitation.schema.json). */
export const INVITATION_SOURCE_ID = 'urn:iserve:contract:1:Invitation';

/** Canonical source: urn:iserve:contract:1:InvitationCreate (docs/contracts/schemas/identity/InvitationCreate.schema.json). */
export const INVITATION_CREATE_SOURCE_ID =
  'urn:iserve:contract:1:InvitationCreate';

/** Canonical source: urn:iserve:contract:1:InvitationPage (docs/contracts/schemas/identity/InvitationPage.schema.json). */
export const INVITATION_PAGE_SOURCE_ID = 'urn:iserve:contract:1:InvitationPage';

/** Canonical source: urn:iserve:contract:1:InvitationPreview (docs/contracts/schemas/identity/InvitationPreview.schema.json). */
export const INVITATION_PREVIEW_SOURCE_ID =
  'urn:iserve:contract:1:InvitationPreview';

/** Canonical source: urn:iserve:contract:1:InvitationAcceptance (docs/contracts/schemas/identity/InvitationAcceptance.schema.json). */
export const INVITATION_ACCEPTANCE_SOURCE_ID =
  'urn:iserve:contract:1:InvitationAcceptance';

/** Canonical source: urn:iserve:contract:1:InvitationToken (docs/contracts/schemas/identity/InvitationToken.schema.json). */
export const INVITATION_TOKEN_SOURCE_ID =
  'urn:iserve:contract:1:InvitationToken';

/** Canonical source: urn:iserve:contract:1:InvitationRegistration (docs/contracts/schemas/identity/InvitationRegistration.schema.json). */
export const INVITATION_REGISTRATION_SOURCE_ID =
  'urn:iserve:contract:1:InvitationRegistration';

/** Canonical source: urn:iserve:contract:1:InvitationRegistrationResult (docs/contracts/schemas/identity/InvitationRegistrationResult.schema.json). */
export const INVITATION_REGISTRATION_RESULT_SOURCE_ID =
  'urn:iserve:contract:1:InvitationRegistrationResult';

export const invitationSchema = z.strictObject({
  invitationId: uuidV7Schema,
  email: email(),
  status: z.enum(['pending', 'accepted', 'revoked', 'expired']),
  createdAt: dateTime(),
  expiresAt: dateTime(),
  acceptedAt: dateTime().nullable(),
  revokedAt: dateTime().nullable(),
});

export type Invitation = z.infer<typeof invitationSchema>;

export const invitationCreateSchema = z.strictObject({
  email: email(),
});

export type InvitationCreate = z.infer<typeof invitationCreateSchema>;

export const invitationPageSchema = z.strictObject({
  items: z.array(invitationSchema),
  pagination: offsetMetaSchema,
});

export type InvitationPage = z.infer<typeof invitationPageSchema>;

/**
 * Public-safe invitation preview. A valid token may reveal only the invited
 * email, its expiry and which onboarding path applies; no profile or account
 * metadata is included.
 */
export const invitationPreviewSchema = z.strictObject({
  status: z.literal('valid'),
  expiresAt: dateTime(),
  email: email(),
  onboarding: z.enum(['create', 'sign_in']),
});

export type InvitationPreview = z.infer<typeof invitationPreviewSchema>;

/**
 * Existing-account acceptance. The token is optional because the browser
 * presents a server-issued HttpOnly continuation cookie instead; exactly one
 * of the two must resolve to a usable invitation.
 */
export const invitationAcceptanceSchema = z.strictObject({
  token: z.string().min(32).optional(),
});

export type InvitationAcceptance = z.infer<typeof invitationAcceptanceSchema>;

export const invitationTokenSchema = z.strictObject({
  token: z.string().min(32),
});

export type InvitationToken = z.infer<typeof invitationTokenSchema>;

/**
 * Direct Lecturer account creation. The invited email and the Lecturer role
 * are never accepted from the client; both come from the invitation record.
 */
export const invitationRegistrationSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  password: z.string().min(8).max(128),
});

export type InvitationRegistration = z.infer<
  typeof invitationRegistrationSchema
>;

export const invitationRegistrationResultSchema = z.strictObject({
  profile: profileSchema,
  /**
   * False only when the account committed but the follow-up sign-in could not
   * establish a session; the Lecturer then signs in normally with the same
   * credentials and no second invitation is consumed.
   */
  sessionEstablished: z.boolean(),
});

export type InvitationRegistrationResult = z.infer<
  typeof invitationRegistrationResultSchema
>;
