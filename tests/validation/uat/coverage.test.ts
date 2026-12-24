import { describe, expect, test } from 'bun:test';
import {
  P24_ACCEPTANCE_IDS,
  P24_UAT_COVERAGE,
} from '../../../scripts/validation/uat/coverage';
import { P01_TO_P24_TRACEABILITY } from '../../../scripts/validation/uat/roadmap-trace';
import {
  MAPPING_CORRECTION_VERSION,
  buildCorrectedCoverage,
} from '../../../scripts/validation/uat/correction';
import { renderMappingCorrectionMarkdown } from '../../../scripts/validation/uat/render';

const BASE =
  import.meta.dir + '/../../../docs/feature/release-validation/run-6a';
const DATA_DIR = import.meta.dir + '/../../../scripts/validation/uat/data';
const FORBIDDEN_CLAIM =
  /\b(APPROVED|SIGNED|SIGNED_OFF|PASSED|EXECUTED_UAT|UAT_EXECUTED|PRODUCTION)\b/;
const TRACE_STATUSES: Record<string, true> = {
  ALREADY_SATISFIED_OFFLINE: true,
  NOT_RUN: true,
  PARTIALLY_VERIFIED_OFFLINE: true,
  PREPARED_NOT_EXECUTED: true,
  BLOCKED_EXTERNAL_DECISION: true,
  PROPOSED: true,
};
type CsvScenario = {
  id: string;
  acceptanceIds: string[];
  roadmapIds: string[];
  expectedResult: string;
};
function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}
function isCsvScenario(value: unknown): value is CsvScenario {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'acceptanceIds' in value &&
    isStringArray(value.acceptanceIds) &&
    'roadmapIds' in value &&
    isStringArray(value.roadmapIds) &&
    'expectedResult' in value &&
    typeof value.expectedResult === 'string'
  );
}
function parseScenarioFile(value: unknown): CsvScenario[] {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('scenarios' in value) ||
    !Array.isArray(value.scenarios) ||
    !value.scenarios.every(isCsvScenario)
  ) {
    throw new Error('invalid scenario file');
  }
  return value.scenarios;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      cell = '';
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.some((value) => value.length > 0)) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

describe('P24 A01-A20 UAT coverage', () => {
  test('defines exactly twenty acceptance criteria with required fields', () => {
    expect(P24_UAT_COVERAGE).toHaveLength(20);
    for (const [index, row] of P24_UAT_COVERAGE.entries()) {
      expect(row.id).toBe(`P24-A${String(index + 1).padStart(2, '0')}`);
      expect(row.area).toBeTruthy();
      expect(row.requirement).toBeTruthy();
      expect(row.acceptanceCriteria).toBeTruthy();
      expect(row.evidence).toBeTruthy();
      expect(row.audience).toBeTruthy();
      expect(row.status).toBe('PROPOSED');
      expect(row.owner).toBeTruthy();
    }
  });
  test('uses exact Run 6A brief definitions for A01-A20', () => {
    expect(P24_ACCEPTANCE_IDS).toHaveLength(20);
    expect(P24_UAT_COVERAGE.map((r) => r.area)).toEqual([
      'UAT scope and entry criteria',
      'Versioned environment and release-candidate identification',
      'Artificial test account requirements',
      'Student invitation and authentication journey',
      'Learning catalog and scenario discovery',
      'Meet the Guest normal completion',
      'Meet the Guest alternative resolution and manual completion',
      'Microphone denial, recovery and interruption',
      'Conversation reconnect and timeout',
      'Catch the Point mixed-answer journey',
      'Contextual eligibility and insufficient-question handling subject to approved mappings',
      'Language Boost item attempts, retry and result handling',
      'Student results, history and withheld states',
      'Lecturer monitoring and authorized result inspection',
      'Research export authorization and privacy boundaries',
      'Indonesian and English UX',
      'Mobile and desktop physical-device checklist',
      'Incident reporting, defect severity and retest procedure',
      'UAT evidence collection and sign-off templates',
      'Traceability matrix covering P01-P24',
    ]);
  });
  test('maps acceptance criteria to required scenario and prerequisite ids', () => {
    const audienceIsolation = P24_UAT_COVERAGE.filter(
      (r) => r.audience === 'ISOLATION',
    );
    expect(audienceIsolation.map((r) => r.id)).toEqual([
      'P24-A01',
      'P24-A02',
      'P24-A17',
      'P24-A18',
      'P24-A19',
      'P24-A20',
    ]);
    const planLevel = new Set([
      'P24-A01',
      'P24-A02',
      'P24-A17',
      'P24-A18',
      'P24-A19',
      'P24-A20',
    ]);
    for (const row of P24_UAT_COVERAGE) {
      expect(row.prerequisiteIds.length).toBeGreaterThan(0);
      if (planLevel.has(row.id)) continue;
      expect(row.scenarioIds.length).toBeGreaterThan(0);
    }
    const corrected = buildCorrectedCoverage();
    expect(corrected).toHaveLength(20);
    expect(corrected.find((r) => r.id === 'P24-A14')?.scenarioIds).toEqual([
      'UAT-LC-04',
    ]);
    expect(corrected.find((r) => r.id === 'P24-A15')?.scenarioIds).toEqual([
      'UAT-LC-06',
    ]);
    expect(corrected.find((r) => r.id === 'P24-A05')?.audience).toBe('MIXED');
    expect(
      corrected
        .find((r) => r.id === 'P24-A05')
        ?.scenarioIds.slice()
        .sort(),
    ).toEqual(['UAT-LC-02', 'UAT-LC-03', 'UAT-ST-02']);
    expect(corrected.some((r) => r.id === 'P24-A21')).toBe(false);
  });
  test('traces P01-P24 with a closed status whitelist and no approval claims', () => {
    expect(P01_TO_P24_TRACEABILITY).toHaveLength(24);
    for (const [index, row] of P01_TO_P24_TRACEABILITY.entries()) {
      expect(row.id).toBe(`P${String(index + 1).padStart(2, '0')}`);
      expect(row.area).toBeTruthy();
      expect(TRACE_STATUSES[row.status]).toBe(true);
      expect(row.status).not.toMatch(FORBIDDEN_CLAIM);
      expect(row.evidenceOrDecision).toBeTruthy();
      expect(row.evidenceOrDecision).not.toMatch(FORBIDDEN_CLAIM);
    }
    expect(P01_TO_P24_TRACEABILITY.find((r) => r.id === 'P24')?.status).toBe(
      'PROPOSED',
    );
    expect(P01_TO_P24_TRACEABILITY.find((r) => r.id === 'P10')?.status).toBe(
      'BLOCKED_EXTERNAL_DECISION',
    );
  });
  test('roadmap traceability CSV matches the P01-P24 source without approval claims', async () => {
    const a20 = P24_UAT_COVERAGE.find((row) => row.id === 'P24-A20');
    expect(a20?.acceptanceCriteria).toContain('uat-roadmap-traceability.csv');
    expect(a20?.evidence).toContain('uat-roadmap-traceability.csv');
    const csv = await Bun.file(`${BASE}/uat-roadmap-traceability.csv`).text();
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(25);
    expect(rows[0]).toEqual([
      'Roadmap ID',
      'Area',
      'Status in Run 6A',
      'Evidence or Pending Decision',
    ]);
    expect(csv).not.toMatch(FORBIDDEN_CLAIM);
    for (const [index, row] of P01_TO_P24_TRACEABILITY.entries()) {
      const cells = rows[index + 1];
      expect(cells).toEqual([
        row.id,
        row.area,
        row.status,
        row.evidenceOrDecision,
      ]);
      expect(TRACE_STATUSES[cells[2]]).toBe(true);
    }
  });
  test('acceptance matrix CSV matches P24-A01..A20 source and stays PROPOSED', async () => {
    const csv = await Bun.file(`${BASE}/uat-acceptance-matrix.csv`).text();
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(21);
    expect(rows[0]).toEqual([
      'ID',
      'Area',
      'Requirement',
      'Acceptance Criteria',
      'Evidence',
      'Audience',
      'Scenario IDs',
      'Prerequisite IDs',
      'Status',
      'Owner',
    ]);
    expect(csv).not.toMatch(FORBIDDEN_CLAIM);
    expect(csv).not.toContain('"P24-A21"');
    const correctionDoc = await Bun.file(
      `${BASE}/uat-mapping-correction-v1.md`,
    ).text();
    expect(correctionDoc).toBe(renderMappingCorrectionMarkdown());
    expect(correctionDoc).toContain(MAPPING_CORRECTION_VERSION);
    expect(correctionDoc).toContain('UAT-LC-07');
    expect(correctionDoc).toContain('PROPOSED_NOT_ACCEPTED');
    expect(correctionDoc).not.toMatch(FORBIDDEN_CLAIM);
    for (const [index, row] of P24_UAT_COVERAGE.entries()) {
      const cells = rows[index + 1];
      expect(cells[0]).toBe(row.id);
      expect(cells[1]).toBe(row.area);
      expect(cells[2]).toBe(row.requirement);
      expect(cells[3]).toBe(row.acceptanceCriteria);
      expect(cells[4]).toBe(row.evidence);
      expect(cells[5]).toBe(row.audience);
      expect(cells[6].split(' ').filter(Boolean).sort()).toEqual(
        [...row.scenarioIds].sort(),
      );
      expect(cells[7].split(' ').filter(Boolean).sort()).toEqual(
        [...row.prerequisiteIds].sort(),
      );
      expect(cells[8]).toBe('PROPOSED');
      expect(cells[9]).toBe(row.owner);
    }
  });
  test('scenario CSV matches Run 6A scenarios and keeps result fields blank', async () => {
    const student = parseScenarioFile(
      await Bun.file(`${DATA_DIR}/student-scenarios.json`).json(),
    );
    const lecturer = parseScenarioFile(
      await Bun.file(`${DATA_DIR}/lecturer-scenarios.json`).json(),
    );
    const csv = await Bun.file(`${BASE}/uat-scenarios.csv`).text();
    const rows = parseCsv(csv);
    const source = [
      ...student.map((scenario) => ({ scenario, audience: 'Student' })),
      ...lecturer.map((scenario) => ({ scenario, audience: 'Lecturer' })),
    ];
    expect(rows).toHaveLength(1 + source.length);
    expect(source).toHaveLength(17);
    expect(csv).not.toMatch(FORBIDDEN_CLAIM);
    expect(csv).toContain('"UAT-LC-06"');
    expect(csv).not.toContain('"UAT-LC-07"');
    for (const [index, { scenario, audience }] of source.entries()) {
      const cells = rows[index + 1];
      expect(cells).toHaveLength(20);
      expect(cells[0]).toBe(scenario.id);
      expect(cells[1]).toBe(audience);
      expect(cells[3]).toBe(scenario.acceptanceIds.join(' '));
      expect(cells[4]).toBe(scenario.roadmapIds.join(' '));
      expect(cells[11]).toBe(scenario.expectedResult);
      for (const resultColumn of [12, 13, 14, 15, 16]) {
        expect(cells[resultColumn]).toBe('');
      }
      expect(cells[19]).toBe('PROPOSED');
    }
  });
  test('A17/A18/A19 templates exist with named blank fields and no approval claims', async () => {
    const [operator, journeys, plan, ...otherDocs] = await Promise.all([
      Bun.file(`${BASE}/uat-operator.md`).text(),
      Bun.file(`${BASE}/uat-journeys.md`).text(),
      Bun.file(`${BASE}/uat-plan.md`).text(),
      Bun.file(`${BASE}/uat-student.md`).text(),
      Bun.file(`${BASE}/uat-lecturer.md`).text(),
      Bun.file(`${BASE}/uat-researcher.md`).text(),
    ]);
    for (const id of [
      'DEV-M01',
      'DEV-M02',
      'DEV-M03',
      'DEV-D01',
      'DEV-D02',
      'DEV-D03',
    ]) {
      const row = operator
        .split('\n')
        .find((line) => line.startsWith(`| ${id} |`));
      expect(row).toBeDefined();
      expect(row).toMatch(/\| (Mobile|Desktop) \| \| \|/);
      expect(row).toMatch(
        /\| \| \| PREPARED_NOT_EXECUTED \| Technical Operator \|$/,
      );
    }
    for (const id of ['INC-001', 'INC-002']) {
      const row = operator
        .split('\n')
        .find((line) => line.startsWith(`| ${id} |`));
      expect(row).toBe(`| ${id} | | | | | | OPEN | | | |`);
    }
    expect(operator).toContain('### Retest procedure');
    const retest = operator
      .split('### Retest procedure')[1]
      .split('## Sign-off template')[0];
    for (let step = 1; step <= 6; step++) {
      expect(retest).toContain(`\n${step}. `);
    }
    for (const id of ['SO-01', 'SO-02', 'SO-03', 'SO-04']) {
      for (const doc of [operator, journeys]) {
        const row = doc
          .split('\n')
          .find((line) => line.startsWith(`| ${id} |`));
        expect(row).toMatch(/\| \| \| \| \|$/);
      }
    }
    expect(
      (
        journeys.match(
          /\| Actual \| Evidence \| Outcome \| Defect \| Retest \|/g,
        ) ?? []
      ).length,
    ).toBe(6);
    expect(
      (journeys.match(/\|  \|  \|  \|  \|  \|/g) ?? []).length,
    ).toBeGreaterThanOrEqual(6);
    expect(journeys).toContain('## Sign-off template (blank until Run 6B)');
    expect(plan).toContain(
      '## 1.2 Physical-device and browser checklist (A17)',
    );
    expect(plan).toContain('DEV-M01..M03');
    expect(plan).toContain('INC-001');
    expect(plan).toContain('SO-01..SO-04');
    for (const doc of [operator, journeys, plan, ...otherDocs]) {
      expect(doc).not.toMatch(FORBIDDEN_CLAIM);
    }
  });
});
