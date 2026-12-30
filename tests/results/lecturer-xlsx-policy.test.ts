import { describe, expect, test } from 'bun:test';
import {
  authorizeLecturerXlsxExport,
  resolveLecturerXlsxPolicy,
} from '../../src/features/results/lecturer-xlsx-policy';

const PROFILE_A = '019a0000-0000-7000-8000-000000000001';
const PROFILE_B = '019a0000-0000-7000-8000-000000000002';

function env(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    ENABLE_LECTURER_XLSX_QA_EXPORT: 'true',
    LECTURER_XLSX_QA_EXPORT_PROFILE_IDS: PROFILE_A,
    ...overrides,
  };
}

describe('lecturer XLSX QA export policy', () => {
  test('fails closed without the explicit QA enable flag', () => {
    const missing = resolveLecturerXlsxPolicy({});
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.failure.status).toBe(503);
      expect(missing.failure.code).toBe('EXPORT_POLICY_REQUIRED');
    }
    for (const value of ['', 'false', 'TRUE', '1', 'yes']) {
      const result = resolveLecturerXlsxPolicy(
        env({ ENABLE_LECTURER_XLSX_QA_EXPORT: value }),
      );
      expect(result.ok).toBe(false);
    }
  });

  test('fails closed for missing, empty or malformed profile allowlists', () => {
    for (const value of [
      undefined,
      '',
      ' ',
      'not-a-uuid',
      `${PROFILE_A},bad`,
      `${PROFILE_A},`,
      ',${PROFILE_A}',
    ]) {
      const result = resolveLecturerXlsxPolicy(
        env({ LECTURER_XLSX_QA_EXPORT_PROFILE_IDS: value }),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.failure.status).toBe(503);
        expect(result.failure.code).toBe('EXPORT_POLICY_REQUIRED');
      }
    }
  });

  test('requires role lecturer and profile allowlist membership', () => {
    expect(
      authorizeLecturerXlsxExport(
        { profileId: PROFILE_A, role: 'student' },
        env(),
      ).ok,
    ).toBe(false);
    const wrongRole = authorizeLecturerXlsxExport(
      { profileId: PROFILE_A, role: 'student' },
      env(),
    );
    expect(wrongRole.ok).toBe(false);
    if (!wrongRole.ok) {
      expect(wrongRole.failure.status).toBe(403);
      expect(wrongRole.failure.code).toBe('PERMISSION_DENIED');
    }
    const notListed = authorizeLecturerXlsxExport(
      { profileId: PROFILE_B, role: 'lecturer' },
      env(),
    );
    expect(notListed.ok).toBe(false);
    if (!notListed.ok) {
      expect(notListed.failure.status).toBe(403);
      expect(notListed.failure.code).toBe('PERMISSION_DENIED');
    }
    const allowed = authorizeLecturerXlsxExport(
      { profileId: PROFILE_A, role: 'lecturer' },
      env({
        LECTURER_XLSX_QA_EXPORT_PROFILE_IDS: ` ${PROFILE_A} , ${PROFILE_B} `,
      }),
    );
    expect(allowed.ok).toBe(true);
  });

  test('release flags default false and are granted only by exact true', () => {
    const defaults = authorizeLecturerXlsxExport(
      { profileId: PROFILE_A, role: 'lecturer' },
      env(),
    );
    expect(defaults).toEqual({
      ok: true,
      release: { studentName: false, questionText: false },
    });
    const nameOnly = authorizeLecturerXlsxExport(
      { profileId: PROFILE_A, role: 'lecturer' },
      env({ LECTURER_XLSX_RELEASE_STUDENT_NAME: 'true' }),
    );
    expect(nameOnly).toEqual({
      ok: true,
      release: { studentName: true, questionText: false },
    });
    const questionOnly = authorizeLecturerXlsxExport(
      { profileId: PROFILE_A, role: 'lecturer' },
      env({ LECTURER_XLSX_RELEASE_QUESTION_TEXT: 'TRUE' }),
    );
    expect(questionOnly).toEqual({
      ok: true,
      release: { studentName: false, questionText: false },
    });
  });
});
