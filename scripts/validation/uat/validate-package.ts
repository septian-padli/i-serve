import {
  P24_ACCEPTANCE_IDS,
  P24_UAT_COVERAGE,
  type P24CoverageRow,
} from './coverage';
import {
  CANONICAL_PREREQUISITE_IDS,
  CANONICAL_SCENARIO_IDS,
  MAPPING_CORRECTION_VERSION,
  applyMappingCorrection,
  buildCorrectedCoverage,
} from './correction';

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

export function validateUatPackage(
  bundle: UatBundle,
  coverage: readonly P24CoverageRow[] = P24_UAT_COVERAGE,
): ValidationResult {
  const errors: string[] = [];
  const seenIds: Record<string, true> = {};
  const acceptanceById: Record<string, string[]> = {};
  const coverageById: Record<string, P24CoverageRow> = {};
  const roadmapById: Record<string, string[]> = {};
  for (const id of ACCEPTANCE_IDS) acceptanceById[id] = [];
  for (const id of ROADMAP_IDS) roadmapById[id] = [];
  for (const row of coverage) {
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

  for (const row of coverage) {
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
  const coverageByIds = new Map(coverage.map((row) => [row.id, row]));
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
  for (const row of coverage) {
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

export type ForwardCorrectionResult = {
  readonly version: string;
  readonly errors: readonly string[];
  readonly result: ValidationResult;
  readonly correctedBundle: UatBundle;
  readonly correctedCoverage: readonly P24CoverageRow[];
};

export function validateForwardCorrection(
  bundle: UatBundle,
): ForwardCorrectionResult {
  const errors: string[] = [];
  const correctedBundle = applyMappingCorrection(bundle);
  const correctedCoverage = buildCorrectedCoverage();
  const canonicalScenarios = [
    ...bundle.student.scenarios,
    ...bundle.lecturer.scenarios,
  ];
  const correctedScenarios = [
    ...correctedBundle.student.scenarios,
    ...correctedBundle.lecturer.scenarios,
  ];
  const canonicalIds = canonicalScenarios.map((scenario) => scenario.id);
  const correctedIds = correctedScenarios.map((scenario) => scenario.id);
  const canonicalIdSet = new Set(canonicalIds);
  if (
    canonicalIds.length !== CANONICAL_SCENARIO_IDS.length ||
    CANONICAL_SCENARIO_IDS.some((id) => !canonicalIdSet.has(id))
  ) {
    errors.push(
      `forward correction requires canonical 17 scenario ids (found ${canonicalIds.length})`,
    );
  }
  if (correctedIds.join('|') !== canonicalIds.join('|')) {
    errors.push('forward correction must preserve scenario ids and order');
  }
  if (correctedCoverage.length !== ACCEPTANCE_IDS.length) {
    errors.push(
      `forward correction must preserve 20 acceptance criteria (found ${correctedCoverage.length})`,
    );
  }
  const acceptanceIdSet = new Set<string>(ACCEPTANCE_IDS);
  if (correctedCoverage.some((row) => !acceptanceIdSet.has(row.id))) {
    errors.push(
      'forward correction must not add acceptance criteria beyond P24-A01..P24-A20',
    );
  }
  if (correctedScenarios.some((scenario) => scenario.id === 'UAT-LC-07')) {
    errors.push('forward correction must not adopt proposed UAT-LC-07');
  }
  if (correctedCoverage.some((row) => row.id === 'P24-A21')) {
    errors.push('forward correction must not adopt proposed P24-A21');
  }
  const prereqIds = bundle.researcher.prerequisites.map((prereq) => prereq.id);
  const prereqSet = new Set(prereqIds);
  if (
    prereqIds.length !== CANONICAL_PREREQUISITE_IDS.length ||
    CANONICAL_PREREQUISITE_IDS.some((id) => !prereqSet.has(id))
  ) {
    errors.push(
      `forward correction requires canonical 9 researcher prerequisites (found ${prereqIds.length})`,
    );
  }
  const scenarioById = new Map(
    correctedScenarios.map((scenario) => [scenario.id, scenario]),
  );
  const coverageById = new Map(correctedCoverage.map((row) => [row.id, row]));
  const lc02 = scenarioById.get('UAT-LC-02');
  const lc03 = scenarioById.get('UAT-LC-03');
  const lc04 = scenarioById.get('UAT-LC-04');
  const lc06 = scenarioById.get('UAT-LC-06');
  if (!lc02 || lc02.acceptanceIds.includes('P24-A14')) {
    errors.push('forward correction must remove P24-A14 from UAT-LC-02');
  }
  if (!lc03 || lc03.acceptanceIds.includes('P24-A14')) {
    errors.push('forward correction must remove P24-A14 from UAT-LC-03');
  }
  if (!lc04 || lc04.acceptanceIds.join(',') !== 'P24-A14') {
    errors.push('forward correction must map UAT-LC-04 only to P24-A14');
  }
  if (!lc06 || lc06.acceptanceIds.join(',') !== 'P24-A15') {
    errors.push('forward correction must retain UAT-LC-06 for P24-A15');
  }
  const a05 = coverageById.get('P24-A05');
  if (
    !a05 ||
    a05.audience !== 'MIXED' ||
    !['UAT-ST-02', 'UAT-LC-02', 'UAT-LC-03'].every((id) =>
      a05.scenarioIds.includes(id),
    )
  ) {
    errors.push(
      'forward correction must map P24-A05 to UAT-ST-02, UAT-LC-02 and UAT-LC-03 as MIXED',
    );
  }
  const a14 = coverageById.get('P24-A14');
  if (!a14 || a14.scenarioIds.join(',') !== 'UAT-LC-04') {
    errors.push('forward correction must map P24-A14 to UAT-LC-04 only');
  }
  const a15 = coverageById.get('P24-A15');
  if (!a15 || a15.scenarioIds.join(',') !== 'UAT-LC-06') {
    errors.push('forward correction must retain UAT-LC-06 for P24-A15');
  }
  const result = validateUatPackage(correctedBundle, correctedCoverage);
  errors.push(...result.errors);
  return {
    version: MAPPING_CORRECTION_VERSION,
    errors,
    result,
    correctedBundle,
    correctedCoverage,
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
  const forward = validateForwardCorrection(bundle);
  const roadmapErrors = validateRoadmapTraceCsv(
    await Bun.file(roadmapPath).text(),
  );
  const errors = [...result.errors, ...forward.errors, ...roadmapErrors];
  const summary =
    errors.length === 0
      ? `UAT package validated: ${result.scenarioCount} scenarios, ${result.prerequisiteCount} prerequisites, ${result.acceptanceCoverage.length} acceptance criteria, ${result.roadmapCoverage.length} roadmap rows; forward correction ${forward.version} validated (${forward.result.scenarioCount} scenarios, ${forward.result.acceptanceCoverage.length} acceptance criteria).`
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
