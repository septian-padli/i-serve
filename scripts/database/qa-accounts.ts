import { LOCAL_FIXTURE_ACCOUNTS } from './fixtures/accounts';

type SeedEnvironment = Record<string, string | undefined>;

/**
 * Runtime-injected password for the local full-seed fixture accounts.
 * No default is stored in source; operators and tests must export a temporary
 * value for the duration of the run and never commit or log it.
 */
export const LOCAL_SEED_ACCOUNT_PASSWORD_ENV = 'LOCAL_SEED_ACCOUNT_PASSWORD';

/**
 * Runtime-injected passwords for the two staging internal-QA accounts.
 * They are supplied only through the process environment (or Compose `-e`),
 * validated below, and never echoed in reports or logs.
 */
export const STAGING_QA_PASSWORD_ENV = {
  lecturer: 'STAGING_QA_LECTURER_PASSWORD',
  student: 'STAGING_QA_STUDENT_PASSWORD',
} as const;

export type StagingQaAccountKey = keyof typeof STAGING_QA_PASSWORD_ENV;

export interface StagingQaAccountDefinition {
  key: StagingQaAccountKey;
  email: string;
  name: string;
  role: 'lecturer' | 'student';
  status: 'active';
  emailVerified: true;
  preferredLocale: 'en' | 'id';
  preferredTheme: 'dark' | 'light';
  passwordEnv: string;
}

function stagingQaAccount(
  key: StagingQaAccountKey,
  email: string,
  passwordEnv: string,
): StagingQaAccountDefinition {
  const fixture = LOCAL_FIXTURE_ACCOUNTS.find(
    (account) => account.email === email,
  );
  if (!fixture) {
    throw new Error(`Fixture account definition is missing for ${email}`);
  }
  if (
    fixture.role !== key ||
    fixture.status !== 'active' ||
    !fixture.emailVerified
  ) {
    throw new Error(
      `Fixture account definition for ${email} must be an active verified ${key}`,
    );
  }
  return {
    key,
    email,
    name: fixture.name,
    role: key,
    status: 'active',
    emailVerified: true,
    preferredLocale: fixture.preferredLocale,
    preferredTheme: fixture.preferredTheme,
    passwordEnv,
  };
}

/**
 * The exact internal-QA identities provisioned by staging initialization.
 * They reuse the local fixture names/locales/themes but are created offline
 * with separately injected staging passwords.
 */
export const STAGING_QA_ACCOUNTS: readonly StagingQaAccountDefinition[] = [
  stagingQaAccount(
    'lecturer',
    'dosen@example.com',
    STAGING_QA_PASSWORD_ENV.lecturer,
  ),
  stagingQaAccount(
    'student',
    'mahasiswa@example.com',
    STAGING_QA_PASSWORD_ENV.student,
  ),
];

/** Validates an injected seed password without including the value in errors. */
export function validateSeedAccountPassword(
  value: string | undefined,
  variableName: string,
): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${variableName} is required for this seed operation`);
  }
  if (value.trim().length === 0) {
    throw new Error(`${variableName} must not be blank`);
  }
  if (value.length < 8 || value.length > 128) {
    throw new Error(`${variableName} must be 8 to 128 characters`);
  }
  return value;
}

/** Resolves and validates an explicit runtime seed password from the environment. */
export function resolveSeedAccountPassword(
  env: SeedEnvironment,
  variableName: string,
): string {
  return validateSeedAccountPassword(env[variableName], variableName);
}

export function resolveStagingQaPasswords(
  env: SeedEnvironment,
): Record<StagingQaAccountKey, string> {
  return {
    lecturer: resolveSeedAccountPassword(env, STAGING_QA_PASSWORD_ENV.lecturer),
    student: resolveSeedAccountPassword(env, STAGING_QA_PASSWORD_ENV.student),
  };
}
