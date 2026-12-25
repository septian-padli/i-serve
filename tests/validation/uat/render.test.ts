import { describe, expect, test } from 'bun:test';

import {
  renderMarkdown,
  renderScenarioCsv,
} from '../../../scripts/validation/uat/render';
import { P24_UAT_COVERAGE } from '../../../scripts/validation/uat/coverage';
import { validateUatPackage } from '../../../scripts/validation/uat/validate-package';

const DATA_DIR = import.meta.dir + '/../../../scripts/validation/uat/data';

async function loadPackage() {
  const [student, lecturer, researcher] = await Promise.all([
    Bun.file(`${DATA_DIR}/student-scenarios.json`).json(),
    Bun.file(`${DATA_DIR}/lecturer-scenarios.json`).json(),
    Bun.file(`${DATA_DIR}/researcher-prerequisites.json`).json(),
  ]);
  return { student, lecturer, researcher };
}

describe('UAT document and CSV renderer', () => {
  test('renders markdown with all A01-A20 rows and required sections', async () => {
    const bundle = await loadPackage();
    const result = validateUatPackage(bundle);
    expect(result.ok).toBe(true);
    const md = renderMarkdown(
      bundle,
      P24_UAT_COVERAGE,
      result.acceptanceCoverage,
    );
    for (const row of P24_UAT_COVERAGE) expect(md).toContain(`| ${row.id} |`);
    expect(md).toContain('BLOCKED_EXTERNAL_DECISION');
    expect(md).toContain('UAT-ST-01');
    expect(md).toContain('UAT-LC-01');
    expect(md).toContain('UAT-RS-01');
    expect(md).toContain('PROPOSED');
  });

  test('renders plan references to named blank templates without approval claims', async () => {
    const bundle = await loadPackage();
    const result = validateUatPackage(bundle);
    const md = renderMarkdown(
      bundle,
      P24_UAT_COVERAGE,
      result.acceptanceCoverage,
    );
    expect(md).toContain('DEV-M01..M03');
    expect(md).toContain('INC-001');
    expect(md).toContain('SO-01..SO-04');
    expect(md).toContain('uat-roadmap-traceability.csv');
    expect(md).not.toMatch(
      /\b(APPROVED|SIGNED|SIGNED_OFF|PASSED|EXECUTED_UAT|UAT_EXECUTED)\b/,
    );
  });

  test('renders CSV with header, all participant-facing scenarios and no result data', async () => {
    const bundle = await loadPackage();
    const csv = renderScenarioCsv(
      bundle.student.scenarios,
      bundle.lecturer.scenarios,
    );
    const lines = csv.trim().split('\n');
    expect(lines[0]).toContain('"ID","Audience","Role","Acceptance IDs"');
    expect(lines).toHaveLength(
      1 + bundle.student.scenarios.length + bundle.lecturer.scenarios.length,
    );
    expect(csv).toContain('UAT-ST-11');
    expect(csv).toContain('UAT-LC-05');
    expect(csv).not.toContain('PASS');
  });

  test('escapes CSV commas, quotes and newlines', () => {
    const csv = renderScenarioCsv(
      [
        {
          id: 'X-1',
          acceptanceIds: ['P24-A01'],
          roadmapIds: ['P01'],
          role: 'Student',
          objective: 'He said "hello", then\nleft',
          preconditions: 'p',
          environment: 'e',
          testData: 'synthetic',
          steps: ['a,b'],
          expectedResult: 'ok',
          actualResult: '',
          evidence: '',
          outcome: '',
          defectRef: '',
          retest: '',
          decisionOwner: 'Owner',
          privacyLimitations: 'none',
          statusLabel: 'PROPOSED',
          participantFacing: true,
        },
      ],
      [],
    );
    expect(csv).toContain('"He said ""hello"", then\nleft"');
    expect(csv).toContain('"a,b"');
  });
});
