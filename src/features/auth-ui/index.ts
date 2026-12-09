export { AuthShell, type AuthShellProps } from './auth-shell';
export {
  AuthUnavailablePanel,
  type AuthUnavailablePanelProps,
} from './auth-unavailable-panel';
export { LoginForm, type LoginFormProps } from './login-form';
export { RegisterForm, type RegisterFormProps } from './register-form';
export {
  BETTER_AUTH_MAX_PASSWORD_LENGTH,
  BETTER_AUTH_MIN_PASSWORD_LENGTH,
  createLoginSchema,
  createRegisterSchema,
} from './schemas';
export { getAuthCopy, type AuthCopy } from './auth-copy';
export type {
  AuthCapabilityAvailability,
  AuthSubmitResult,
  LoginFormValues,
  RegisterFormValues,
} from './types';
