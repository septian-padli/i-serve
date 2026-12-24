import { describe, expect, test } from 'bun:test';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  Scenario,
  UatBundle,
} from '../../../scripts/validation/uat/validate-package';
import {
  runValidatorCli,
  validateForwardCorrection,
  validateRoadmapTraceCsv,
  validateUatPackage,
} from '../../../scripts/validation/uat/validate-package';
import {
  applyMappingCorrection,
  buildCorrectedCoverage,
} from '../../../scripts/validation/uat/correction';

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
    const forward = validateForwardCorrection({
      student,
      lecturer,
      researcher,
    });
    expect(forward.errors).toEqual([]);
    expect(forward.result.ok).toBe(true);
    expect(forward.result.scenarioCount).toBe(17);
    expect(forward.result.prerequisiteCount).toBe(9);
    expect(forward.result.acceptanceCoverage).toHaveLength(20);
    expect(forward.result.roadmapCoverage).toHaveLength(24);
    const forwardLecturer = new Map(
      forward.correctedBundle.lecturer.scenarios.map((scenario) => [
        scenario.id,
        scenario,
      ]),
    );
    expect(forwardLecturer.get('UAT-LC-02')?.acceptanceIds).toEqual([
      'P24-A05',
    ]);
    expect(forwardLecturer.get('UAT-LC-03')?.acceptanceIds).toEqual([
      'P24-A05',
    ]);
    expect(forwardLecturer.get('UAT-LC-04')?.acceptanceIds).toEqual([
      'P24-A14',
    ]);
    expect(forwardLecturer.get('UAT-LC-04')?.steps.join(' ')).toContain(
      'authorized result inspection',
    );
    expect(forwardLecturer.get('UAT-LC-06')?.acceptanceIds).toEqual([
      'P24-A15',
    ]);
    expect(forwardLecturer.has('UAT-LC-07')).toBe(false);
    expect(
      forward.correctedCoverage.find((row) => row.id === 'P24-A14')
        ?.scenarioIds,
    ).toEqual(['UAT-LC-04']);
    expect(forward.correctedCoverage.some((row) => row.id === 'P24-A21')).toBe(
      false,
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
    const researcher = await loadResearcher();
    researcher.prerequisites = [];
    const result = validateUatPackage({
      student: await load('student'),
      lecturer: await load('lecturer'),
      researcher,
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) => e.includes('uncovered acceptance ids')),
    ).toBe(true);
  });

  test('rejects acceptance id absent from coverage scenarioIds', async () => {
    const lecturer = await load('lecturer');
    lecturer.scenarios[1].acceptanceIds = ['P24-A03'];
    const result = validateUatPackage({
      student: await load('student'),
      lecturer,
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) =>
        e.includes('UAT-LC-02 claims P24-A03 absent from coverage scenarioIds'),
      ),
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

  test('rejects coverage row listing a scenario that does not claim its acceptance id', async () => {
    const lecturer = await load('lecturer');
    const target = lecturer.scenarios.find((s) => s.id === 'UAT-LC-02');
    if (!target) throw new Error('missing UAT-LC-02');
    target.acceptanceIds = [];
    const result = validateUatPackage({
      student: await load('student'),
      lecturer,
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) =>
        e.includes(
          'P24-A14 lists scenario UAT-LC-02 that does not claim P24-A14',
        ),
      ),
    ).toBe(true);
    const corrected = applyMappingCorrection({
      student: await load('student'),
      lecturer: await load('lecturer'),
      researcher: await loadResearcher(),
    });
    const lc04 = corrected.lecturer.scenarios.find((s) => s.id === 'UAT-LC-04');
    if (!lc04) throw new Error('missing UAT-LC-04');
    lc04.acceptanceIds = ['P24-A21'];
    const correctedResult = validateUatPackage(
      corrected,
      buildCorrectedCoverage(),
    );
    expect(correctedResult.ok).toBe(false);
    expect(
      correctedResult.errors.some((e) =>
        e.includes('unknown acceptance id P24-A21'),
      ),
    ).toBe(true);
  });
  test('rejects Run 4 dependency naming a Run 5 item', async () => {
    const student = await load('student');
    student.scenarios[0].dependency =
      'Run 4 dependency (P09 learning audio); Run 5 dependency (P18 authentication).';
    const result = validateUatPackage({
      student,
      lecturer: await load('lecturer'),
      researcher: await loadResearcher(),
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((error) =>
        error.includes('Run 4 dependency names unrelated P09'),
      ),
    ).toBe(true);
  });
  test('validates P01-P24 roadmap CSV and rejects missing rows', () => {
    const csv = readFileSync(
      join(
        import.meta.dir,
        '../../../docs/feature/release-validation/run-6a/uat-roadmap-traceability.csv',
      ),
      'utf8',
    );
    expect(validateRoadmapTraceCsv(csv)).toEqual([]);
    const broken = csv
      .split('\n')
      .filter((line) => !line.startsWith('"P24"'))
      .join('\n');
    expect(validateRoadmapTraceCsv(broken)).toContain(
      'roadmap traceability CSV missing roadmap: P24',
    );
  });
  test('validator CLI rejects a broken roadmap CSV path', async () => {
    const csv = readFileSync(
      join(
        import.meta.dir,
        '../../../docs/feature/release-validation/run-6a/uat-roadmap-traceability.csv',
      ),
      'utf8',
    );
    const broken = csv
      .split('\n')
      .filter((line) => !line.startsWith('"P24"'))
      .join('\n');
    const temp = mkdtempSync(join(tmpdir(), 'iserve-uat-roadmap-'));
    try {
      const brokenPath = join(temp, 'uat-roadmap-traceability.csv');
      writeFileSync(brokenPath, broken);
      const result = await runValidatorCli(DATA_DIR, brokenPath);
      expect(result.exitCode).toBe(1);
      expect(
        result.errors.some((error) => error.includes('missing roadmap: P24')),
      ).toBe(true);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
  test('validator CLI returns zero on baseline and nonzero on mutated data', async () => {
    const baseline = await runValidatorCli();
    expect(baseline.exitCode).toBe(0);
    expect(baseline.summary).toContain('17 scenarios');
    const temp = mkdtempSync(join(tmpdir(), 'iserve-uat-validator-'));
    try {
      cpSync(DATA_DIR, temp, { recursive: true });
      const studentPath = join(temp, 'student-scenarios.json');
      const student = JSON.parse(readFileSync(studentPath, 'utf8')) as {
        scenarios: Array<Record<string, unknown>>;
      };
      student.scenarios[0].expectedResult = '';
      writeFileSync(studentPath, JSON.stringify(student));
      const mutated = await runValidatorCli(temp);
      expect(mutated.exitCode).toBe(1);
      expect(
        mutated.errors.some((error) => error.includes('expectedResult')),
      ).toBe(true);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
  test('all /admin route literals in UAT steps exist in the application route tree', async () => {
    const adminRoot = join(
      import.meta.dir,
      '../../../src/app/(lecturer)/admin',
    );
    const routes: string[] = [];
    const walk = (dir: string, segments: string[]) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          walk(join(dir, entry.name), [...segments, entry.name]);
        } else if (entry.name === 'page.tsx') {
          routes.push(segments.join('/'));
        }
      }
    };
    walk(adminRoot, ['admin']);
    const matchesRoute = (candidate: string): boolean => {
      const segments = candidate.replace(/^\//, '').split('/');
      return routes.some((route) => {
        const routeSegments = route.split('/');
        return (
          routeSegments.length === segments.length &&
          segments.every(
            (segment, index) =>
              routeSegments[index].startsWith('[') ||
              segment === routeSegments[index],
          )
        );
      });
    };
    const bad: Array<{ id: string; route: string }> = [];
    const all = [
      ...(await load('student')).scenarios,
      ...(await load('lecturer')).scenarios,
    ];
    for (const scenario of all) {
      const text = scenario.steps.join('\n');
      for (const match of text.matchAll(/\/admin(?:\/[A-Za-z0-9_\-\[\]]+)*/g)) {
        if (!matchesRoute(match[0]))
          bad.push({ id: scenario.id, route: match[0] });
      }
    }
    expect(bad).toEqual([]);
  });
  test('rejects malformed researcher prerequisites and duplicate stop conditions', async () => {
    const extended = {
      student: await load('student'),
      lecturer: await load('lecturer'),
      researcher: await loadResearcher(),
    };
    const lc07 = structuredClone(
      extended.lecturer.scenarios.find((s) => s.id === 'UAT-LC-06'),
    );
    if (!lc07) throw new Error('missing UAT-LC-06');
    lc07.id = 'UAT-LC-07';
    extended.lecturer.scenarios.push(lc07);
    const forward = validateForwardCorrection(extended);
    expect(
      forward.errors.some((error) =>
        error.includes('canonical 17 scenario ids'),
      ),
    ).toBe(true);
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
