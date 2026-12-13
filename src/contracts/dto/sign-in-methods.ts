import { z } from 'zod';
import { dateTime, email, uri } from '../formats';

/** Canonical source: urn:iserve:contract:1:SignInMethods (docs/contracts/schemas/identity/SignInMethods.schema.json). */
export const SIGN_IN_METHODS_SOURCE_ID = 'urn:iserve:contract:1:SignInMethods';

/** Canonical source: urn:iserve:contract:1:GoogleSignInStart (docs/contracts/schemas/identity/GoogleSignInStart.schema.json). */
export const GOOGLE_SIGN_IN_START_SOURCE_ID =
  'urn:iserve:contract:1:GoogleSignInStart';

/** Canonical source: urn:iserve:contract:1:GoogleSignInStartResult (docs/contracts/schemas/identity/GoogleSignInStartResult.schema.json). */
export const GOOGLE_SIGN_IN_START_RESULT_SOURCE_ID =
  'urn:iserve:contract:1:GoogleSignInStartResult';

/** Canonical source: urn:iserve:contract:1:GoogleLinkRequest (docs/contracts/schemas/identity/GoogleLinkRequest.schema.json). */
export const GOOGLE_LINK_REQUEST_SOURCE_ID =
  'urn:iserve:contract:1:GoogleLinkRequest';

/** Canonical source: urn:iserve:contract:1:GoogleDisconnectRequest (docs/contracts/schemas/identity/GoogleDisconnectRequest.schema.json). */
export const GOOGLE_DISCONNECT_REQUEST_SOURCE_ID =
  'urn:iserve:contract:1:GoogleDisconnectRequest';

/** Canonical source: urn:iserve:contract:1:SetInitialPasswordRequest (docs/contracts/schemas/identity/SetInitialPasswordRequest.schema.json). */
export const SET_INITIAL_PASSWORD_REQUEST_SOURCE_ID =
  'urn:iserve:contract:1:SetInitialPasswordRequest';

/** Canonical source: urn:iserve:contract:1:GoogleReauthRequest (docs/contracts/schemas/identity/GoogleReauthRequest.schema.json). */
export const GOOGLE_REAUTH_REQUEST_SOURCE_ID =
  'urn:iserve:contract:1:GoogleReauthRequest';

export const uiLocaleSchema = z.enum(['en', 'id']);
export const googleSignInIntentSchema = z.enum([
  'sign_in',
  'sign_up',
  'invite',
]);
export const signInMethodReauthMethodSchema = z.enum(['password', 'google']);

const providerPasswordSchema = z.string().min(1).max(128);

export const signInMethodsSchema = z.strictObject({
  hasPassword: z.boolean(),
  google: z
    .strictObject({
      connected: z.boolean(),
      email: email().nullable(),
      linkedAt: dateTime().nullable(),
    })
    .nullable(),
  canSetPassword: z.boolean(),
  canChangePassword: z.boolean(),
  canDisconnectGoogle: z.boolean(),
  reauth: z.strictObject({
    method: signInMethodReauthMethodSchema,
    maxSessionAgeSeconds: z.number().int().min(1),
  }),
});
export type SignInMethods = z.infer<typeof signInMethodsSchema>;

export const googleSignInStartSchema = z.strictObject({
  intent: googleSignInIntentSchema,
  locale: uiLocaleSchema,
});
export type GoogleSignInStart = z.infer<typeof googleSignInStartSchema>;

export const googleSignInStartResultSchema = z.strictObject({
  url: uri(),
});
export type GoogleSignInStartResult = z.infer<
  typeof googleSignInStartResultSchema
>;

export const googleReauthRequestSchema = z.strictObject({
  locale: uiLocaleSchema,
});
export type GoogleReauthRequest = z.infer<typeof googleReauthRequestSchema>;

export const googleLinkRequestSchema = z.strictObject({
  password: providerPasswordSchema.optional(),
});
export type GoogleLinkRequest = z.infer<typeof googleLinkRequestSchema>;

export const googleDisconnectRequestSchema = z.strictObject({
  password: providerPasswordSchema.optional(),
});
export type GoogleDisconnectRequest = z.infer<
  typeof googleDisconnectRequestSchema
>;

export const setInitialPasswordRequestSchema = z
  .strictObject({
    newPassword: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'Password confirmation does not match',
    path: ['confirmPassword'],
  });
export type SetInitialPasswordRequest = z.infer<
  typeof setInitialPasswordRequestSchema
>;
