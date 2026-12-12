import { z } from 'zod';
import { dateTime, email } from '../formats';
import { offsetMetaSchema } from './learning';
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

export const invitationPreviewSchema = z.strictObject({
  status: z.literal('valid'),
  expiresAt: dateTime(),
});

export type InvitationPreview = z.infer<typeof invitationPreviewSchema>;

export const invitationAcceptanceSchema = z.strictObject({
  token: z.string().min(32),
});

export type InvitationAcceptance = z.infer<typeof invitationAcceptanceSchema>;

export const invitationTokenSchema = z.strictObject({
  token: z.string().min(32),
});

export type InvitationToken = z.infer<typeof invitationTokenSchema>;
