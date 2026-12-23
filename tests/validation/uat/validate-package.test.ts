import { describe, expect, test } from 'bun:test';

import type {
  Scenario,
  UatBundle,
} from '../../../scripts/validation/uat/validate-package';
import { validateUatPackage } from '../../../scripts/validation/uat/validate-package';

const DATA_DIR = import.meta.dir + '/../../../scripts/validation/uat/data';

async function load(role: 'student' | 'lecturer') {
  return (await Bun.file(`${DATA_DIR}/${role}-scenarios.json`).json()) as {
    scenarios: Scenario[];
  };
}

async function loadResearcher(): Promise<UatBundle['researcher']> {
  return (await Bun.file(
    `${DATA_DIR}/researcher-prerequisites.json`,
  ).json()) as UatBundle['researcher'];
}

describe('UAT package validator', () => {
  test('accepts complete coherent baseline with all A01-A20 covered', async () => {
    const student = await load('student');
    const lecturer = await load('lecturer');
    const researcher = await loadResearcher();
    const result = validateUatPackage({ student, lecturer, researcher });

    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.acceptanceCoverage).toEqual(
      [...Array(20)].map((_, i) => `P24-A${String(i + 1).padStart(2, '0')}`),
    );
    expect(result.roadmapCoverage).toEqual(
      [...Array(24)].map((_, i) => `P${String(i + 1).padStart(2, '0')}`),
    );
  });

  test('rejects unknown roadmap id', async () => {
    const student = await load('student');
    student.scenarios[0].roadmapIds = ['P99'];
    const result = validateUatPackage({
      student,
      lecturer: await load('lecturer'),
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('UAT-ST-01 unknown roadmap id P99');
  });

  test('rejects duplicate scenario id', async () => {
    const student = await load('student');
    student.scenarios[1].id = student.scenarios[0].id;
    const result = validateUatPackage({
      student,
      lecturer: await load('lecturer'),
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('duplicate scenario id: UAT-ST-01');
  });

  test('rejects unknown acceptance id and missing mandatory field', async () => {
    const lecturer = await load('lecturer');
    lecturer.scenarios[0].acceptanceIds = ['P24-A99'];
    lecturer.scenarios[0].expectedResult = '';
    const result = validateUatPackage({
      student: await load('student'),
      lecturer,
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) => e.includes('unknown acceptance id P24-A99')),
    ).toBe(true);
    expect(result.errors.some((e) => e.includes('expectedResult'))).toBe(true);
  });

  test('rejects participantFacing scenario with fabricated outcome or evidence', async () => {
    const student = await load('student');
    student.scenarios[0].outcome = 'PASS';
    student.scenarios[0].evidence = 'screenshot.png';
    const result = validateUatPackage({
      student,
      lecturer: await load('lecturer'),
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) =>
        e.includes('outcome/actualResult/evidence must stay blank'),
      ),
    ).toBe(true);
  });

  test('rejects missing A01-A20 coverage', async () => {
    const student = await load('student');
    student.scenarios = student.scenarios.filter((s) => s.id !== 'UAT-ST-11');
    const result = validateUatPackage({
      student,
      lecturer: await load('lecturer'),
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) => e.includes('uncovered acceptance ids')),
    ).toBe(true);
  });

  test('rejects duplicate acceptance id across scenarios', async () => {
    const lecturer = await load('lecturer');
    lecturer.scenarios[1].acceptanceIds = ['P24-A04'];
    const result = validateUatPackage({
      student: await load('student'),
      lecturer,
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) =>
        e.includes('uncovered acceptance ids: P24-A14'),
      ),
    ).toBe(true);
    expect(
      result.errors.some((e) => e.includes('absent from coverage scenarioIds')),
    ).toBe(true);
  });

  test('rejects invalid statusLabel and non-synthetic test data marker', async () => {
    const student = await load('student');
    student.scenarios[0].statusLabel = 'PASS_OFFLINE';
    student.scenarios[0].testData = 'Participant record from UAT';
    const result = validateUatPackage({
      student,
      lecturer: await load('lecturer'),
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) => e.includes('statusLabel must be PROPOSED')),
    ).toBe(true);
    expect(
      result.errors.some((e) =>
        e.includes('testData must be explicitly synthetic'),
      ),
    ).toBe(true);
  });

  test('rejects malformed researcher prerequisites and duplicate stop conditions', async () => {
    const researcher = await loadResearcher();
    researcher.prerequisites[0].status = 'APPROVED';
    researcher.stopConditions.push(researcher.stopConditions[0]);
    const result = validateUatPackage({
      student: await load('student'),
      lecturer: await load('lecturer'),
      researcher,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('status must be one of'))).toBe(
      true,
    );
    expect(
      result.errors.some((e) => e.includes('duplicate stop condition')),
    ).toBe(true);
  });
});
