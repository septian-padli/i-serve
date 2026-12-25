export {
  AuthShell,
  type AuthIllustrationVariant,
  type AuthShellProps,
} from './auth-shell';
export {
  AuthOAuthNotice,
  type AuthOAuthNoticeProps,
} from './auth-oauth-notice';
export { InternalQaNotice } from './internal-qa-notice';
export {
  AuthUnavailablePanel,
  type AuthUnavailablePanelProps,
} from './auth-unavailable-panel';
export {
  ForgotPasswordForm,
  type ForgotPasswordFormProps,
} from './forgot-password-form';
export { InvitePanel, type InvitePanelProps } from './invite-panel';
export {
  LecturerInvitationForm,
  type LecturerInvitationFormProps,
  type LecturerInvitationFormValues,
} from './lecturer-invitation-form';
export { LoginForm, type LoginFormProps } from './login-form';
export { RegisterForm, type RegisterFormProps } from './register-form';
export {
  ResetPasswordForm,
  type ResetPasswordFormProps,
} from './reset-password-form';
export {
  BETTER_AUTH_MAX_PASSWORD_LENGTH,
  BETTER_AUTH_MIN_PASSWORD_LENGTH,
  createLecturerInvitationSchema,
  createLoginSchema,
  createRecoverySchema,
  createRegisterSchema,
  createResetSchema,
  type RecoveryFormValues,
  type ResetFormValues,
} from './schemas';
export { classifyAuthLinkToken, type AuthLinkTokenState } from './token-state';
export { getAuthCopy, type AuthCopy } from './auth-copy';
export {
  registrationUnavailableError,
  resendOutcomeForStatus,
  type ResendOutcome,
} from './status-mapping';
export {
  CheckEmailPanel,
  type CheckEmailPanelProps,
} from './check-email-panel';
export {
  ResendVerificationControl,
  type ResendVerificationControlProps,
} from './resend-verification';
export {
  VerificationRequiredPanel,
  type VerificationRequiredPanelProps,
} from './verification-required-panel';
export {
  VerifyEmailPanel,
  type VerifyEmailPanelProps,
} from './verify-email-panel';
export type {
  AuthCapabilityAvailability,
  AuthSubmitResult,
  LoginFormValues,
  RegisterFormValues,
} from './types';
