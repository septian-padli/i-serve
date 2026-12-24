import { P24_UAT_COVERAGE, type P24CoverageRow } from './coverage';
import { P01_TO_P24_TRACEABILITY } from './roadmap-trace';
import {
  renderLecturerMarkdown,
  renderMappingCorrectionMarkdown,
  renderMarkdown,
  renderResearcherMarkdown,
  renderScenarioCsv,
  renderStudentMarkdown,
} from './render';
import { J6_15_TO_J6_20 } from './journeys';
import {
  validateForwardCorrection,
  validateUatPackage,
  type UatBundle,
} from './validate-package';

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
    lines.push('- **Run 6B result template (blank until executed):**');
    lines.push(
      `| Actual | Evidence | Outcome | Defect | Retest |`,
      `| --- | --- | --- | --- | --- |`,
      `| ${journey.blankResultTemplate.actual} | ${journey.blankResultTemplate.evidence} | ${journey.blankResultTemplate.outcome} | ${journey.blankResultTemplate.defect} | ${journey.blankResultTemplate.retest} |`,
    );
    lines.push('');
  }
  lines.push(
    '## Sign-off template (blank until Run 6B)',
    '',
    '| Sign-off ID | Role | Evidence reference | Decision | Signature | Date |',
    '| --- | --- | --- | --- | --- | --- |',
    '| SO-01 | Technical Operator (environment readiness) | | | | |',
    '| SO-02 | Lecturer representative | | | | |',
    '| SO-03 | Researcher (academic / privacy gates) | | | | |',
    '| SO-04 | Student representative | | | | |',
    '',
  );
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
    'P24-A17: prepared checklist matrix only; no physical device, browser, accessibility or responsive validation was executed offline. Every row stays `PREPARED_NOT_EXECUTED` until Run 6B fills the blank fields after UAT-RS-06 and UAT-RS-09.',
  );
  lines.push('');
  lines.push(
    '| ID | Form factor | OS / version (blank) | Browser / version (blank) | Viewport & zoom | Locale | Scenario / check | Evidence file (blank) | Result (blank) | Status | Owner |',
  );
  lines.push(
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  lines.push(
    '| DEV-M01 | Mobile | | | 320px, 200% zoom | ID | UAT-ST-05 mic denial, recovery and interruption | | | PREPARED_NOT_EXECUTED | Technical Operator |',
  );
  lines.push(
    '| DEV-M02 | Mobile | | | 320px, 200% zoom | ID / EN | UAT-ST-11 bilingual UI and English exercise content | | | PREPARED_NOT_EXECUTED | Technical Operator |',
  );
  lines.push(
    '| DEV-M03 | Mobile | | | Standard mobile viewport | ID | UAT-ST-03 Meet the Guest normal completion | | | PREPARED_NOT_EXECUTED | Technical Operator |',
  );
  lines.push(
    '| DEV-D01 | Desktop | | | Standard desktop viewport | ID | UAT-ST-06 conversation reconnect and timeout | | | PREPARED_NOT_EXECUTED | Technical Operator |',
  );
  lines.push(
    '| DEV-D02 | Desktop | | | Standard desktop viewport, 200% zoom | ID / EN | UAT-LC-04 monitoring and authorized result inspection | | | PREPARED_NOT_EXECUTED | Technical Operator |',
  );
  lines.push(
    '| DEV-D03 | Desktop | | | Standard desktop viewport | ID | UAT-LC-06 research export authorization and privacy boundaries | | | PREPARED_NOT_EXECUTED | Technical Operator |',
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
    '## Incident register template (P24-A18; blank until Run 6B)',
    '',
  );
  lines.push(
    '| Incident ID | Scenario / Journey ID | Severity | Summary & reproduction steps | Sanitized evidence ref | Decision owner | Status | Fix ref | Retest result | Retested by / date |',
  );
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  lines.push('| INC-001 | | | | | | OPEN | | | |');
  lines.push('| INC-002 | | | | | | OPEN | | | |');
  lines.push('', '### Incident report detail (blank until Run 6B)', '');
  lines.push('| Field | Value |');
  lines.push('| --- | --- |');
  lines.push('| Incident ID / Scenario ID | |');
  lines.push('| Severity (release-blocking / non-blocking logged) | |');
  lines.push('| Reproduction steps and sanitized evidence | |');
  lines.push('| Decision owner (Technical Operator / Researcher) | |');
  lines.push('| Fix reference and retest result | |');
  lines.push('', '### Retest procedure', '');
  lines.push(
    '1. Log the incident in the register above with scenario/journey ID, severity, sanitized evidence and decision owner; never attach raw audio, transcript or participant identity.',
  );
  lines.push(
    '2. Release-blocking defects stop UAT immediately and escalate to Technical Operator (technical) or Researcher (academic/privacy); non-blocking defects are logged and may continue with explicit note.',
  );
  lines.push(
    '3. Apply the approved fix in the Run 6B environment; record the fix reference and increment the incident retest attempt counter.',
  );
  lines.push(
    '4. Re-run the affected scenario and any linked journeys from the original preconditions using the same synthetic test data; capture blank result fields (Actual, Evidence, Outcome, Defect, Retest).',
  );
  lines.push(
    '5. If the issue persists, reopen the incident as release-blocking; if resolved, record retest result and retester/date, then obtain decision-owner sign-off before resuming UAT.',
  );
  lines.push(
    '6. Cross-check stop conditions and authorization boundaries after retest; no retest claim is entered during Run 6A.',
  );
  lines.push('', '## Sign-off template (P24-A19; blank until Run 6B)', '');
  lines.push(
    '| Sign-off ID | Role | Evidence reference | Decision | Signature | Date |',
  );
  lines.push('| --- | --- | --- | --- | --- | --- |');
  lines.push('| SO-01 | Technical Operator (environment readiness) | | | | |');
  lines.push('| SO-02 | Lecturer representative | | | | |');
  lines.push('| SO-03 | Researcher (academic / privacy gates) | | | | |');
  lines.push('| SO-04 | Student representative | | | | |');
  lines.push('');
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
  const forward = validateForwardCorrection(bundle);
  if (forward.errors.length > 0) {
    console.error('UAT forward correction validation FAILED:');
    for (const error of forward.errors) console.error(`- ${error}`);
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
    Bun.write(
      `${base}/uat-mapping-correction-v1.md`,
      renderMappingCorrectionMarkdown(),
    ),
  ]);
  console.log(
    `UAT package validated: ${result.scenarioCount} scenarios, ${result.prerequisiteCount} prerequisites, ${result.acceptanceCoverage.length} acceptance criteria, ${P01_TO_P24_TRACEABILITY.length} roadmap rows; forward correction ${forward.version} validated; 9 Run 6A docs + 1 forward correction generated.`,
  );
}

await main();
