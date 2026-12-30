import type { DomainFailure } from '../learning-content/http';
import type { LecturerXlsxRelease } from './lecturer-xlsx-types';

const UUID_V7_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const LECTURER_XLSX_QA_ENABLE_FLAG =
  'ENABLE_LECTURER_XLSX_QA_EXPORT' as const;
export const LECTURER_XLSX_QA_PROFILE_IDS_FLAG =
  'LECTURER_XLSX_QA_EXPORT_PROFILE_IDS' as const;
export const LECTURER_XLSX_RELEASE_STUDENT_NAME_FLAG =
  'LECTURER_XLSX_RELEASE_STUDENT_NAME' as const;
export const LECTURER_XLSX_RELEASE_QUESTION_TEXT_FLAG =
  'LECTURER_XLSX_RELEASE_QUESTION_TEXT' as const;

export type LecturerXlsxEnv = Readonly<Record<string, string | undefined>>;

export interface LecturerXlsxPolicy {
  /** Explicit server-side QA export permission list (profile IDs, not emails). */
  allowedProfileIds: ReadonlySet<string>;
  release: LecturerXlsxRelease;
}

export type LecturerXlsxPolicyResult =
  | { ok: true; policy: LecturerXlsxPolicy }
  | { ok: false; failure: DomainFailure };

export type LecturerXlsxAuthorizationResult =
  | { ok: true; release: LecturerXlsxRelease }
  | { ok: false; failure: DomainFailure };

function policyFailure(detail: string): LecturerXlsxPolicyResult {
  return {
    ok: false,
    failure: {
      status: 503,
      code: 'EXPORT_POLICY_REQUIRED',
      detail,
    },
  };
}

/**
 * Reads the fail-closed QA XLSX export configuration. Every value is
 * server-owned; the allowlist is matched by profile ID, never email or role.
 */
export function resolveLecturerXlsxPolicy(
  env: LecturerXlsxEnv = process.env,
): LecturerXlsxPolicyResult {
  if (env[LECTURER_XLSX_QA_ENABLE_FLAG] !== 'true') {
    return policyFailure(
      'Lecturer QA XLSX export is disabled until explicit server-side QA permission is configured',
    );
  }
  const rawIds = env[LECTURER_XLSX_QA_PROFILE_IDS_FLAG];
  if (typeof rawIds !== 'string' || rawIds.trim().length === 0) {
    return policyFailure(
      'Lecturer QA XLSX export requires an explicit profile allowlist',
    );
  }
  const entries = rawIds.split(',').map((value) => value.trim());
  if (
    entries.length === 0 ||
    entries.some((value) => value.length === 0 || !UUID_V7_PATTERN.test(value))
  ) {
    return policyFailure(
      'Lecturer QA XLSX export profile allowlist is malformed',
    );
  }
  return {
    ok: true,
    policy: {
      allowedProfileIds: new Set(entries),
      release: {
        studentName: env[LECTURER_XLSX_RELEASE_STUDENT_NAME_FLAG] === 'true',
        questionText: env[LECTURER_XLSX_RELEASE_QUESTION_TEXT_FLAG] === 'true',
      },
    },
  };
}

/**
 * Independent authorization run by both XLSX endpoints after the session
 * guard. Role, explicit QA allowlist and release flags are all required and
 * fail closed; viewing access or a query flag never substitutes for them.
 */
export function authorizeLecturerXlsxExport(
  identity: { profileId: string; role: string },
  env: LecturerXlsxEnv = process.env,
): LecturerXlsxAuthorizationResult {
  const resolved = resolveLecturerXlsxPolicy(env);
  if (!resolved.ok) return resolved;
  if (identity.role !== 'lecturer') {
    return {
      ok: false,
      failure: {
        status: 403,
        code: 'PERMISSION_DENIED',
        detail: 'Role is not permitted',
      },
    };
  }
  if (!resolved.policy.allowedProfileIds.has(identity.profileId)) {
    return {
      ok: false,
      failure: {
        status: 403,
        code: 'PERMISSION_DENIED',
        detail: 'Explicit QA export permission is required',
      },
    };
  }
  return { ok: true, release: resolved.policy.release };
}
