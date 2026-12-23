import { P24_UAT_COVERAGE, type P24CoverageRow } from './coverage';
import { P01_TO_P24_TRACEABILITY } from './roadmap-trace';
import {
  renderLecturerMarkdown,
  renderMarkdown,
  renderResearcherMarkdown,
  renderScenarioCsv,
  renderStudentMarkdown,
} from './render';
import { J6_15_TO_J6_20 } from './journeys';
import { validateUatPackage, type UatBundle } from './validate-package';

const DATA_DIR = import.meta.dir + '/data';

async function loadBundle(): Promise<UatBundle> {
  const [student, lecturer, researcher] = await Promise.all([
    Bun.file(`${DATA_DIR}/student-scenarios.json`).json(),
    Bun.file(`${DATA_DIR}/lecturer-scenarios.json`).json(),
    Bun.file(`${DATA_DIR}/researcher-prerequisites.json`).json(),
  ]);
  return { student, lecturer, researcher };
}

function coverageRows(
  bundle: UatBundle,
): Record<string, { scenarios: string[]; prerequisites: string[] }> {
  const rows: Record<string, { scenarios: string[]; prerequisites: string[] }> =
    {};
  for (const row of P24_UAT_COVERAGE)
    rows[row.id] = { scenarios: [], prerequisites: [] };
  for (const scenario of [
    ...bundle.student.scenarios,
    ...bundle.lecturer.scenarios,
  ]) {
    for (const id of scenario.acceptanceIds)
      rows[id]?.scenarios.push(scenario.id);
  }
  for (const prereq of bundle.researcher.prerequisites) {
    for (const id of prereq.acceptanceIds)
      rows[id]?.prerequisites.push(prereq.id);
  }
  return rows;
}

function renderJourneysMarkdown(): string {
  const lines = [
    '# J6-15 .. J6-20 Cross-Audience Offline Journey Matrix',
    '',
    '> Status: `NOT_RUN_OFFLINE` for all six journeys. Run 6A is strict offline preparation only; no browser, database, provider, real UAT, participant data or approvals.',
    '',
    '| ID | Audience | Acceptance IDs | Scenario IDs | Status |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const journey of J6_15_TO_J6_20) {
    lines.push(
      `| ${journey.id} | ${journey.audience} | ${journey.acceptanceIds.join(', ')} | ${journey.scenarioIds.join(', ')} | ${journey.status} |`,
    );
  }
  lines.push('', '## Journey detail', '');
  for (const journey of J6_15_TO_J6_20) {
    lines.push(`### ${journey.id} — ${journey.title}`, '');
    lines.push(`- **Audience:** ${journey.audience}`);
    lines.push(`- **Acceptance IDs:** ${journey.acceptanceIds.join(', ')}`);
    lines.push(`- **Linked scenarios:** ${journey.scenarioIds.join(', ')}`);
    lines.push(`- **Status:** ${journey.status}`);
    lines.push('- **Steps:**');
    for (const step of journey.steps) lines.push(`  1. ${step}`);
    lines.push(`- **Expected result:** ${journey.expectedResult}`);
    lines.push(`- **Evidence to capture in Run 6B:** ${journey.evidence}`);
    lines.push(
      `- **Participant limitation:** ${journey.participantLimitation}`,
    );
    lines.push('');
  }
  return lines.join('\n');
}

function renderOperatorMarkdown(bundle: UatBundle): string {
  const lines = [
    '# Run 6B UAT Operator Handoff',
    '',
    '> Status: `PREPARATION_ONLY_NO_PARTICIPANT_UAT` | Run 6A generated offline.',
    '> Run 6B prerequisites are compiled by M0 at `docs/feature/release-validation/run-6a/run-6b-prerequisites.md`; this document is the H4 source input.',
    '',
    '## Mandatory prerequisites before any live UAT',
    '',
    '| ID | Owner | Status | Acceptance IDs | Title | Activation condition |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const prereq of bundle.researcher.prerequisites) {
    lines.push(
      `| ${prereq.id} | ${prereq.owner} | ${prereq.status} | ${prereq.acceptanceIds.join(', ')} | ${prereq.title} | ${prereq.activationCondition} |`,
    );
  }
  lines.push('', '## Stop conditions', '');
  for (const stop of bundle.researcher.stopConditions) lines.push(`- ${stop}`);
  lines.push(
    '',
    '## Physical-device and browser checklist (mobile + desktop; Run 6B only)',
    '',
  );
  lines.push(
    '| Item | Approved device / browser | Evidence file | Status | Owner |',
  );
  lines.push('| --- | --- | --- | --- | --- |');
  lines.push(
    '| Mobile microphone denial and recovery | | | OPEN (blank checklist template; approved matrix OPEN) | Technical Operator |',
  );
  lines.push(
    '| Mobile 320px / 200% zoom / locale ID-EN | | | OPEN (blank checklist template; approved matrix OPEN) | Technical Operator |',
  );
  lines.push(
    '| Desktop microphone, reconnect and timeout | | | OPEN (blank checklist template; approved matrix OPEN) | Technical Operator |',
  );
  lines.push(
    '| Desktop monitoring and authorized result inspection | | | OPEN (blank checklist template; approved matrix OPEN) | Technical Operator |',
  );
  lines.push(
    '',
    '> Fill only in Run 6B after UAT-RS-06 and UAT-RS-09 are approved; Run 6A executed no physical device or browser checks.',
    '',
    '## Environment, accounts and devices',
    '',
  );
  lines.push(
    '- Synthetic accounts only; public self-registration never grants Lecturer access.',
  );
  lines.push(
    '- Provision Lecturer accounts through approved operator process; never use real participant identity or credentials.',
  );
  lines.push(
    '- Run 6B environment, approved device/browser matrix, provider quota and budget remain OPEN (UAT-RS-06, UAT-RS-09).',
  );
  lines.push(
    '- Voice recording persistence and transcript persistence remain disabled pending O-12 approval (`docs/REQUIREMENTS.md` §8 and BR-006; UAT-RS-04).',
  );
  lines.push(
    '- No Docker, database, external network, provider call or browser was used in Run 6A.',
  );
  lines.push(
    '',
    '## Versioned environment and release-candidate record (blank until Run 6B)',
    '',
  );
  lines.push('| Field | Value | Owner | Status |');
  lines.push('| --- | --- | --- | --- |');
  lines.push('| Build / release candidate ID | | Technical Operator | OPEN |');
  lines.push(
    '| Environment identity and version | | Technical Operator | OPEN |',
  );
  lines.push('| Synthetic account inventory | | Technical Operator | OPEN |');
  lines.push(
    '| Approved physical device / browser matrix | | Technical Operator | OPEN |',
  );
  lines.push('', '## Defect triage and rollback', '');
  lines.push(
    `- Release-blocking: ${bundle.researcher.defectTriage.releaseBlocking.join('; ')}.`,
  );
  lines.push(
    `- Logged non-blocking: ${bundle.researcher.defectTriage.nonBlockingWithLog.join('; ')}.`,
  );
  lines.push(`- Escalation: ${bundle.researcher.defectTriage.escalation}`);
  lines.push(
    '- Rollback: no Run 6A schema or runtime change; revert this documentation-only commit if required. Run 6B rollback follows `docs/feature/conversation/run-3/migration-rollback.md` and `docs/DEPLOYMENT.md`.',
  );
  lines.push(
    '',
    '## Incident report, defect severity and retest procedure',
    '',
  );
  lines.push('| Field | Value (blank until Run 6B) |');
  lines.push('| --- | --- |');
  lines.push('| Incident ID / Scenario ID | |');
  lines.push('| Severity (release-blocking / non-blocking logged) | |');
  lines.push('| Reproduction steps and sanitized evidence | |');
  lines.push('| Decision owner (Technical Operator / Researcher) | |');
  lines.push('| Fix reference and retest result | |');
  lines.push(
    '- Non-blocking defects are logged without blocking the Run 6B journey; release-blocking defects stop UAT and require retest before continuation.',
    '',
    '## Evidence and signoff templates (blank until Run 6B)',
    '',
    '| Sign-off role | Evidence reference | Decision | Signature | Date |',
    '| --- | --- | --- | --- | --- |',
    '| Student representative | | | | |',
    '| Lecturer | | | | |',
    '| Researcher (academic / privacy gates) | | | | |',
    '| Technical Operator (environment readiness) | | | | |',
    '',
  );
  lines.push(
    '- Never fabricate participant feedback, scores, screenshots, signatures or approvals.',
  );
  lines.push(
    '- Keep raw audio out of logs and exports; do not enable transcript persistence before approval.',
  );
  lines.push(
    '- All acceptance rows stay `PROPOSED` until Run 6B executes against an approved environment.',
  );
  lines.push('');
  return lines.join('\n');
}

function renderAcceptanceCsv(
  rows: Record<string, { scenarios: string[]; prerequisites: string[] }>,
): string {
  const header =
    'ID,Area,Requirement,Acceptance Criteria,Evidence,Audience,Scenario IDs,Prerequisite IDs,Status,Owner';
  const lines = [header];
  for (const row of P24_UAT_COVERAGE as readonly P24CoverageRow[]) {
    const linked = rows[row.id];
    lines.push(
      [
        row.id,
        row.area,
        row.requirement,
        row.acceptanceCriteria,
        row.evidence,
        row.audience,
        linked.scenarios.join(' '),
        linked.prerequisites.join(' '),
        row.status,
        row.owner,
      ]
        .map((cell) => `"${cell.replaceAll('"', '""')}"`)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}
function renderRoadmapTraceCsv(): string {
  const header =
    'Roadmap ID,Area,Status in Run 6A,Evidence or Pending Decision';
  const lines = [header];
  for (const row of P01_TO_P24_TRACEABILITY) {
    lines.push(
      [row.id, row.area, row.status, row.evidenceOrDecision]
        .map((cell) => `"${cell.replaceAll('"', '""')}"`)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}
async function main() {
  const bundle = await loadBundle();
  const result = validateUatPackage(bundle);
  if (!result.ok) {
    console.error('UAT package validation FAILED:');
    for (const error of result.errors) console.error(`- ${error}`);
    process.exit(1);
  }

  const rows = coverageRows(bundle);
  const base =
    import.meta.dir + '/../../../docs/feature/release-validation/run-6a';
  await Promise.all([
    Bun.write(
      `${base}/uat-plan.md`,
      renderMarkdown(bundle, P24_UAT_COVERAGE, result.acceptanceCoverage),
    ),
    Bun.write(`${base}/uat-acceptance-matrix.csv`, renderAcceptanceCsv(rows)),
    Bun.write(`${base}/uat-roadmap-traceability.csv`, renderRoadmapTraceCsv()),
    Bun.write(
      `${base}/uat-scenarios.csv`,
      renderScenarioCsv(bundle.student.scenarios, bundle.lecturer.scenarios),
    ),
    Bun.write(`${base}/uat-journeys.md`, renderJourneysMarkdown()),
    Bun.write(`${base}/uat-operator.md`, renderOperatorMarkdown(bundle)),
    Bun.write(
      `${base}/uat-student.md`,
      renderStudentMarkdown(bundle.student.scenarios),
    ),
    Bun.write(
      `${base}/uat-lecturer.md`,
      renderLecturerMarkdown(bundle.lecturer.scenarios),
    ),
    Bun.write(`${base}/uat-researcher.md`, renderResearcherMarkdown(bundle)),
  ]);
  console.log(
    `UAT package validated: ${result.scenarioCount} scenarios, ${result.prerequisiteCount} prerequisites, ${result.acceptanceCoverage.length} acceptance criteria, ${P01_TO_P24_TRACEABILITY.length} roadmap rows; 9 docs generated.`,
  );
}

await main();
