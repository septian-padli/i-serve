export interface LoginFormValues {
  email: string;
  password: string;
}

export interface RegisterFormValues {
  name: string;
  email: string;
  password: string;
}

/**
 * Machine-readable failure kind for flows that render more than one alert.
 * `COOLDOWN` marks a throttled retry; `INVALID_TOKEN` marks an unusable reset
 * link. Every other failure stays a technical error.
 */
export type AuthSubmitErrorCode = 'COOLDOWN' | 'INVALID_TOKEN' | 'TECHNICAL';

export type AuthSubmitResult<FieldName extends string = string> =
  | void
  | {
      ok: true;
      redirectTo?: string;
    }
  | {
      ok: false;
      error: string;
      errorCode?: AuthSubmitErrorCode;
      fieldErrors?: Partial<Record<FieldName, string>>;
    };

export interface AuthCapabilityAvailability {
  /**
   * Google OAuth requires configured provider credentials and O-09 policy.
   * Defaults to false so unavailable OAuth is surfaced honestly.
   */
  googleOAuthAvailable?: boolean;
  /**
   * Email password recovery requires configured email transport (SYS-06 / O-09).
   * Defaults to false so recovery is never shown as sending fake emails.
   */
  passwordResetAvailable?: boolean;
  /**
   * Lecturer invitation acceptance requires O-09 invitation lifecycle support.
   * Defaults to false in the initial foundation.
   */
  lecturerInviteAvailable?: boolean;
}
