import { PROFILE_SOURCE_ID, profileSchema, type Profile } from './profile';

/**
 * The authenticated caller projection returned by GET /api/v1/me.
 * It intentionally aliases the canonical Profile wire shape; Better Auth
 * session records remain library-owned and are not exposed as a second DTO.
 */
export const CURRENT_USER_SOURCE_ID = PROFILE_SOURCE_ID;

export const currentUserSchema = profileSchema;

export type CurrentUser = Profile;
