import {
  P24_ACCEPTANCE_IDS,
  P24_UAT_COVERAGE,
  type P24CoverageRow,
} from './coverage';

export type ValidationResult = {
  readonly ok: boolean;
  readonly errors: string[];
  readonly scenarioCount: number;
  readonly prerequisiteCount: number;
  readonly acceptanceCoverage: readonly string[];
  readonly roadmapCoverage: readonly string[];
};

export type Scenario = {
  id: string;
  acceptanceIds: string[];
  roadmapIds: string[];
  role: string;
  objective: string;
  dependency?: string;
  preconditions: string;
  environment: string;
  testData: string;
  steps: string[];
  expectedResult: string;
  actualResult: string;
  evidence: string;
  outcome: string;
  defectRef: string;
  retest: string;
  decisionOwner: string;
  privacyLimitations: string;
  statusLabel: string;
  participantFacing: boolean;
};

export type Prerequisite = {
  id: string;
  acceptanceIds: string[];
  roadmapIds: string[];
  title: string;
  owner: string;
  status: string;
  evidenceOrDecision: string;
  impact: string;
  activationCondition: string;
};

export type UatBundle = {
  student: { scenarios: Scenario[] };
  lecturer: { scenarios: Scenario[] };
  researcher: {
    prerequisites: Prerequisite[];
    stopConditions: string[];
    defectTriage: {
      releaseBlocking: string[];
      nonBlockingWithLog: string[];
      escalation: string;
    };
    signoffBlockers: string[];
  };
};

const ACCEPTANCE_IDS = P24_ACCEPTANCE_IDS;
const ROADMAP_IDS = Object.freeze(
  Array.from({ length: 24 }, (_, i) => `P${String(i + 1).padStart(2, '0')}`),
);
const VALID_PREREQUISITE_STATUSES: Record<string, true> = {
  OPEN: true,
  BLOCKED_EXTERNAL_DECISION: true,
  PARTIALLY_VERIFIED_OFFLINE: true,
};

const REQUIRED_FIELDS = [
  'role',
  'objective',
  'preconditions',
  'environment',
  'testData',
  'expectedResult',
  'decisionOwner',
  'privacyLimitations',
  'statusLabel',
] as const;

const BLANK_UNTIL_UAT_FIELDS = [
  'actualResult',
  'evidence',
  'outcome',
  'defectRef',
  'retest',
] as const;

const RUN_DEPENDENCY_ITEMS: Record<'4' | '5', Record<string, true>> = {
  '4': { P10: true, P11: true, P16: true, P17: true },
  '5': {
    P09: true,
    P13: true,
    P18: true,
    P19: true,
    P20: true,
    P21: true,
    P22: true,
  },
};

const PLAN_LEVEL_ACCEPTANCE_IDS: Record<string, true> = {
  'P24-A01': true,
  'P24-A02': true,
  'P24-A17': true,
  'P24-A18': true,
  'P24-A19': true,
  'P24-A20': true,
};

export function validateUatPackage(bundle: UatBundle): ValidationResult {
  const errors: string[] = [];
  const seenIds: Record<string, true> = {};
  const acceptanceById: Record<string, string[]> = {};
  const coverageById: Record<string, P24CoverageRow> = {};
  const roadmapById: Record<string, string[]> = {};
  for (const id of ACCEPTANCE_IDS) acceptanceById[id] = [];
  for (const id of ROADMAP_IDS) roadmapById[id] = [];
  for (const row of P24_UAT_COVERAGE) {
    if (coverageById[row.id]) errors.push(`duplicate coverage row: ${row.id}`);
    coverageById[row.id] = row;
  }
  for (const id of ACCEPTANCE_IDS) {
    if (!coverageById[id]) errors.push(`missing coverage row: ${id}`);
  }

  const scenarios: Scenario[] = [
    ...bundle.student.scenarios,
    ...bundle.lecturer.scenarios,
  ];
  for (const scenario of scenarios) {
    if (!scenario.id) {
      errors.push('scenario missing id');
      continue;
    }
    if (seenIds[scenario.id])
      errors.push(`duplicate scenario id: ${scenario.id}`);
    seenIds[scenario.id] = true;

    for (const field of REQUIRED_FIELDS) {
      if (
        typeof scenario[field] !== 'string' ||
        scenario[field].trim() === ''
      ) {
        errors.push(`${scenario.id} missing required field ${field}`);
      }
    }
    if (
      typeof scenario.dependency !== 'string' ||
      !/Run (4|5) dependency/i.test(scenario.dependency)
    ) {
      errors.push(
        `${scenario.id} dependency must mark pending Run 4/Run 5 dependency`,
      );
    } else {
      for (const match of scenario.dependency.matchAll(
        /Run (4|5) dependency \(([^)]*)\)/g,
      )) {
        const run = match[1] as '4' | '5';
        const ids = match[2].match(/P\d{2}/g) ?? [];
        for (const id of ids) {
          if (!RUN_DEPENDENCY_ITEMS[run][id]) {
            errors.push(
              `${scenario.id} Run ${run} dependency names unrelated ${id}`,
            );
          }
        }
      }
    }
    if (
      !Array.isArray(scenario.acceptanceIds) ||
      scenario.acceptanceIds.length === 0
    ) {
      errors.push(`${scenario.id} missing acceptanceIds`);
    }
    if (!Array.isArray(scenario.steps) || scenario.steps.length === 0) {
      errors.push(`${scenario.id} missing steps`);
    }
    if (scenario.statusLabel !== 'PROPOSED') {
      errors.push(`${scenario.id} statusLabel must be PROPOSED`);
    }
    for (const field of BLANK_UNTIL_UAT_FIELDS) {
      if (typeof scenario[field] !== 'string') {
        errors.push(`${scenario.id} missing required field ${field}`);
      } else if (scenario.participantFacing && scenario[field].trim() !== '') {
        errors.push(
          `${scenario.id} outcome/actualResult/evidence must stay blank before live UAT`,
        );
      }
    }
    if (!/\b(synthetic|example\.test|mock)\b/i.test(scenario.testData)) {
      errors.push(`${scenario.id} testData must be explicitly synthetic`);
    }
    for (const id of scenario.roadmapIds ?? []) {
      if (!roadmapById[id]) {
        errors.push(`${scenario.id} unknown roadmap id ${id}`);
      } else {
        roadmapById[id].push(scenario.id);
      }
    }
    for (const id of scenario.acceptanceIds ?? []) {
      if (!acceptanceById[id]) {
        errors.push(`${scenario.id} unknown acceptance id ${id}`);
        continue;
      }
      const audience = coverageById[id].audience;
      const scenarioAudience = bundle.student.scenarios.includes(scenario)
        ? 'STUDENT'
        : 'LECTURER';
      if (audience !== 'MIXED' && audience !== scenarioAudience) {
        errors.push(
          `${scenario.id} acceptance id ${id} belongs to ${audience} audience`,
        );
      }
      if (acceptanceById[id].includes(scenario.id)) {
        errors.push(`${scenario.id} duplicate acceptance id ${id}`);
      }
      acceptanceById[id].push(scenario.id);
    }
  }

  const prerequisiteIds: Record<string, true> = {};
  for (const prereq of bundle.researcher.prerequisites) {
    if (!prereq.id) {
      errors.push('prerequisite missing id');
      continue;
    }
    if (prerequisiteIds[prereq.id])
      errors.push(`duplicate prerequisite id: ${prereq.id}`);
    prerequisiteIds[prereq.id] = true;
    for (const field of [
      'title',
      'owner',
      'status',
      'evidenceOrDecision',
      'impact',
      'activationCondition',
    ] as const) {
      if (typeof prereq[field] !== 'string' || prereq[field].trim() === '') {
        errors.push(`${prereq.id} missing required field ${field}`);
      }
    }
    if (!VALID_PREREQUISITE_STATUSES[prereq.status]) {
      errors.push(
        `${prereq.id} status must be one of OPEN, BLOCKED_EXTERNAL_DECISION, PARTIALLY_VERIFIED_OFFLINE`,
      );
    }
    if (
      !Array.isArray(prereq.acceptanceIds) ||
      prereq.acceptanceIds.length === 0
    ) {
      errors.push(`${prereq.id} missing acceptanceIds`);
    }
    for (const id of prereq.roadmapIds ?? []) {
      if (!roadmapById[id]) {
        errors.push(`${prereq.id} unknown roadmap id ${id}`);
      } else {
        roadmapById[id].push(prereq.id);
      }
    }
    for (const id of prereq.acceptanceIds ?? []) {
      if (!acceptanceById[id]) {
        errors.push(`${prereq.id} unknown acceptance id ${id}`);
      } else {
        acceptanceById[id].push(prereq.id);
      }
    }
  }

  for (const row of P24_UAT_COVERAGE) {
    for (const id of row.scenarioIds) {
      if (!seenIds[id])
        errors.push(`${row.id} references unknown scenario ${id}`);
    }
    for (const id of row.prerequisiteIds) {
      if (!prerequisiteIds[id])
        errors.push(`${row.id} references unknown prerequisite ${id}`);
    }
    if (row.audience !== 'ISOLATION' && row.scenarioIds.length === 0)
      errors.push(`${row.id} must reference at least one scenario`);
    if (row.audience === 'ISOLATION' && row.scenarioIds.length > 0)
      errors.push(`${row.id} is ISOLATION and must not reference scenarios`);
    if (
      row.prerequisiteIds.length === 0 ||
      !row.prerequisiteIds.every((id) => prerequisiteIds[id])
    )
      acceptanceById[row.id] = [];
  }

  for (const id of Object.keys(PLAN_LEVEL_ACCEPTANCE_IDS))
    acceptanceById[id].push('uat-plan.md');
  roadmapById['P24'].push('uat-plan.md');

  const uncovered = ACCEPTANCE_IDS.filter(
    (id) => acceptanceById[id].length === 0,
  );
  if (uncovered.length > 0)
    errors.push(`uncovered acceptance ids: ${uncovered.join(', ')}`);

  const uncoveredRoadmap = ROADMAP_IDS.filter(
    (id) => roadmapById[id].length === 0,
  );
  if (uncoveredRoadmap.length > 0)
    errors.push(`uncovered roadmap ids: ${uncoveredRoadmap.join(', ')}`);

  const seenStop: Record<string, true> = {};
  for (const stop of bundle.researcher.stopConditions ?? []) {
    if (seenStop[stop]) errors.push(`duplicate stop condition: ${stop}`);
    seenStop[stop] = true;
  }
  if ((bundle.researcher.stopConditions ?? []).length === 0) {
    errors.push('researcher stopConditions must not be empty');
  }
  const coverageByIds = new Map(P24_UAT_COVERAGE.map((row) => [row.id, row]));
  for (const scenario of scenarios) {
    for (const id of scenario.acceptanceIds) {
      const row = coverageByIds.get(id);
      if (!row) continue;
      if (!row.scenarioIds.includes(scenario.id)) {
        errors.push(
          `${scenario.id} claims ${id} absent from coverage scenarioIds`,
        );
      }
    }
  }
  for (const prereq of bundle.researcher.prerequisites) {
    for (const id of prereq.acceptanceIds) {
      const row = coverageByIds.get(id);
      if (!row) continue;
      if (!row.prerequisiteIds.includes(prereq.id)) {
        errors.push(
          `${prereq.id} claims ${id} absent from coverage prerequisiteIds`,
        );
      }
    }
  }
  const scenarioById = new Map(
    scenarios.map((scenario) => [scenario.id, scenario]),
  );
  const prerequisiteById = new Map(
    bundle.researcher.prerequisites.map((prereq) => [prereq.id, prereq]),
  );
  for (const row of P24_UAT_COVERAGE) {
    for (const id of row.scenarioIds) {
      const scenario = scenarioById.get(id);
      if (scenario && !scenario.acceptanceIds.includes(row.id)) {
        errors.push(
          `${row.id} lists scenario ${id} that does not claim ${row.id}`,
        );
      }
    }
    for (const id of row.prerequisiteIds) {
      const prereq = prerequisiteById.get(id);
      if (prereq && !prereq.acceptanceIds.includes(row.id)) {
        errors.push(
          `${row.id} lists prerequisite ${id} that does not claim ${row.id}`,
        );
      }
    }
  }
  const acceptanceCoverage = ACCEPTANCE_IDS.filter(
    (id) => (acceptanceById[id]?.length ?? 0) > 0,
  );
  const roadmapCoverage = ROADMAP_IDS.filter(
    (id) => (roadmapById[id]?.length ?? 0) > 0,
  );
  return {
    ok: errors.length === 0,
    errors,
    scenarioCount: scenarios.length,
    prerequisiteCount: bundle.researcher.prerequisites.length,
    acceptanceCoverage,
    roadmapCoverage,
  };
}

export function validateRoadmapTraceCsv(csvText: string): string[] {
  const errors: string[] = [];
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0 || !lines[0].startsWith('Roadmap ID,')) {
    errors.push('roadmap traceability CSV missing Roadmap ID header');
    return errors;
  }
  const seen = new Set<string>();
  for (const line of lines.slice(1)) {
    const parsed = line.match(/^"([^"]+)","([^"]+)","([^"]+)","([^"]+)"$/);
    const quoted = line.match(/^"([^"]+)"/);
    const id = quoted ? quoted[1] : line.split(',')[0];
    if (!/^P\d{2}$/.test(id)) {
      errors.push(`roadmap traceability CSV has invalid ID: ${id}`);
      continue;
    }
    if (!parsed) {
      errors.push(
        `roadmap traceability CSV row needs 4 non-empty cells: ${id}`,
      );
    }
    if (seen.has(id)) errors.push(`roadmap traceability CSV duplicate: ${id}`);
    seen.add(id);
  }
  for (const id of ROADMAP_IDS) {
    if (!seen.has(id))
      errors.push(`roadmap traceability CSV missing roadmap: ${id}`);
  }
  return errors;
}

export async function loadUatBundle(
  dataDir: string = `${import.meta.dir}/data`,
): Promise<UatBundle> {
  const [student, lecturer, researcher] = await Promise.all([
    Bun.file(`${dataDir}/student-scenarios.json`).json(),
    Bun.file(`${dataDir}/lecturer-scenarios.json`).json(),
    Bun.file(`${dataDir}/researcher-prerequisites.json`).json(),
  ]);
  return {
    student: student as UatBundle['student'],
    lecturer: lecturer as UatBundle['lecturer'],
    researcher: researcher as UatBundle['researcher'],
  };
}

export async function runValidatorCli(
  dataDir: string = `${import.meta.dir}/data`,
  roadmapPath: string = `${import.meta.dir}/../../../docs/feature/release-validation/run-6a/uat-roadmap-traceability.csv`,
): Promise<{ exitCode: number; summary: string; errors: string[] }> {
  const bundle = await loadUatBundle(dataDir);
  const result = validateUatPackage(bundle);
  const roadmapErrors = validateRoadmapTraceCsv(
    await Bun.file(roadmapPath).text(),
  );
  const errors = [...result.errors, ...roadmapErrors];
  const summary =
    errors.length === 0
      ? `UAT package validated: ${result.scenarioCount} scenarios, ${result.prerequisiteCount} prerequisites, ${result.acceptanceCoverage.length} acceptance criteria, ${result.roadmapCoverage.length} roadmap rows.`
      : `UAT package validation FAILED: ${errors.length} error(s)`;
  return { exitCode: errors.length === 0 ? 0 : 1, summary, errors };
}

if (import.meta.main) {
  const result = await runValidatorCli();
  if (result.errors.length > 0) {
    console.error(result.summary);
    for (const error of result.errors) console.error(`- ${error}`);
  } else {
    console.log(result.summary);
  }
  process.exit(result.exitCode);
}
