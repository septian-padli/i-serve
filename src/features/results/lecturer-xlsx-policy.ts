import type { DomainFailure } from '../learning-content/http';
import type { LecturerXlsxRelease } from './lecturer-xlsx-types';

export const LECTURER_XLSX_ENABLE_FLAG = 'ENABLE_LECTURER_XLSX_EXPORT' as const;
export const LECTURER_XLSX_RELEASE_STUDENT_NAME_FLAG =
  'LECTURER_XLSX_RELEASE_STUDENT_NAME' as const;
export const LECTURER_XLSX_RELEASE_QUESTION_TEXT_FLAG =
  'LECTURER_XLSX_RELEASE_QUESTION_TEXT' as const;

export type LecturerXlsxEnv = Readonly<Record<string, string | undefined>>;

export type LecturerXlsxAuthorizationResult =
  | { ok: true; release: LecturerXlsxRelease }
  | { ok: false; failure: DomainFailure };

/** Reads the fail-closed XLSX export configuration. Every value is server-owned. */
export function resolveLecturerXlsxPolicy(
  env: LecturerXlsxEnv = process.env,
): LecturerXlsxAuthorizationResult {
  if (env[LECTURER_XLSX_ENABLE_FLAG] !== 'true') {
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'EXPORT_POLICY_REQUIRED',
        detail: 'Lecturer XLSX export is not enabled on this server',
      },
    };
  }
  return {
    ok: true,
    release: {
      studentName: env[LECTURER_XLSX_RELEASE_STUDENT_NAME_FLAG] === 'true',
      questionText: env[LECTURER_XLSX_RELEASE_QUESTION_TEXT_FLAG] === 'true',
    },
  };
}

/**
 * Independent authorization run by both XLSX endpoints after the session
 * guard: the export must be enabled and the caller must be a Lecturer.
 */
export function authorizeLecturerXlsxExport(
  identity: { role: string },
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
  return resolved;
}
