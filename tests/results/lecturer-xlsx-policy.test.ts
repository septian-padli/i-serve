import { describe, expect, test } from 'bun:test';
import {
  authorizeLecturerXlsxExport,
  resolveLecturerXlsxPolicy,
} from '../../src/features/results/lecturer-xlsx-policy';

function env(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return { ENABLE_LECTURER_XLSX_EXPORT: 'true', ...overrides };
}

describe('lecturer XLSX export policy', () => {
  test('fails closed without the explicit enable flag', () => {
    const missing = resolveLecturerXlsxPolicy({});
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.failure.status).toBe(503);
      expect(missing.failure.code).toBe('EXPORT_POLICY_REQUIRED');
    }
    for (const value of ['', 'false', 'TRUE', '1', 'yes']) {
      const result = resolveLecturerXlsxPolicy(
        env({ ENABLE_LECTURER_XLSX_EXPORT: value }),
      );
      expect(result.ok).toBe(false);
    }
  });

  test('permits any lecturer and no other role, without a profile list', () => {
    expect(authorizeLecturerXlsxExport({ role: 'lecturer' }, env()).ok).toBe(
      true,
    );
    const wrongRole = authorizeLecturerXlsxExport({ role: 'student' }, env());
    expect(wrongRole.ok).toBe(false);
    if (!wrongRole.ok) {
      expect(wrongRole.failure.status).toBe(403);
      expect(wrongRole.failure.code).toBe('PERMISSION_DENIED');
    }
  });

  test('release flags default false and are granted only by exact true', () => {
    expect(authorizeLecturerXlsxExport({ role: 'lecturer' }, env())).toEqual({
      ok: true,
      release: { studentName: false, questionText: false },
    });
    expect(
      authorizeLecturerXlsxExport(
        { role: 'lecturer' },
        env({ LECTURER_XLSX_RELEASE_STUDENT_NAME: 'true' }),
      ),
    ).toEqual({
      ok: true,
      release: { studentName: true, questionText: false },
    });
    expect(
      authorizeLecturerXlsxExport(
        { role: 'lecturer' },
        env({ LECTURER_XLSX_RELEASE_QUESTION_TEXT: 'TRUE' }),
      ),
    ).toEqual({
      ok: true,
      release: { studentName: false, questionText: false },
    });
  });
});
