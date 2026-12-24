import type { P24CoverageRow } from './coverage';
import type { Prerequisite, Scenario, UatBundle } from './validate-package';

function csvCell(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function scenarioFields(
  s: Scenario,
  audience: 'Student' | 'Lecturer',
): string[] {
  return [
    s.id,
    audience,
    s.role,
    s.acceptanceIds.join(' '),
    s.roadmapIds.join(' '),
    s.objective,
    s.dependency ?? '',
    s.preconditions,
    s.environment,
    s.testData,
    s.steps.join(' | '),
    s.expectedResult,
    s.actualResult,
    s.evidence,
    s.outcome,
    s.defectRef,
    s.retest,
    s.decisionOwner,
    s.privacyLimitations,
    s.statusLabel,
  ];
}

export function renderScenarioCsv(
  student: Scenario[],
  lecturer: Scenario[],
): string {
  const header = [
    'ID',
    'Audience',
    'Role',
    'Acceptance IDs',
    'Roadmap IDs',
    'Objective',
    'Dependency',
    'Preconditions',
    'Environment',
    'Test Data',
    'Steps',
    'Expected Result',
    'Actual Result',
    'Evidence',
    'Outcome',
    'Defect Ref',
    'Retest',
    'Decision Owner',
    'Privacy Limitations',
    'Status',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const s of student)
    lines.push(scenarioFields(s, 'Student').map(csvCell).join(','));
  for (const s of lecturer)
    lines.push(scenarioFields(s, 'Lecturer').map(csvCell).join(','));
  return lines.join('\n') + '\n';
}

function renderScenarioTable(scenarios: Scenario[], audience: string): string {
  const lines = [
    `| ID | Audiens | Peran | P24 / Roadmap | Tujuan | Status |`,
    `| --- | --- | --- | --- | --- | --- |`,
  ];
  for (const s of scenarios) {
    lines.push(
      `| ${s.id} | ${audience} | ${s.role} | ${s.acceptanceIds.join(', ')} / ${s.roadmapIds.join(', ')} | ${s.objective} | ${s.statusLabel} |`,
    );
  }
  return lines.join('\n');
}

function renderScenarioDetail(scenarios: Scenario[]): string {
  const lines: string[] = [];
  for (const s of scenarios) {
    lines.push(`### ${s.id} — ${s.objective}`, '');
    lines.push(`- **Peran:** ${s.role}`);
    lines.push(
      `- **Cakupan:** ${s.acceptanceIds.join(', ')} (${s.roadmapIds.join(', ')})`,
    );
    if (s.dependency)
      lines.push(`- **Ketergantungan Run 4/5:** ${s.dependency}`);
    lines.push(`- **Prasyarat:** ${s.preconditions}`);
    lines.push(`- **Lingkungan:** ${s.environment}`);
    lines.push(`- **Data uji:** ${s.testData}`);
    lines.push('- **Langkah:**');
    for (const [i, step] of s.steps.entries())
      lines.push(`  ${i + 1}. ${step}`);
    lines.push(`- **Hasil diharapkan:** ${s.expectedResult}`);
    lines.push(`- **Hasil aktual:** ${s.actualResult || '(belum dijalankan)'}`);
    lines.push(`- **Bukti:** ${s.evidence || '(belum ada)'}`);
    lines.push(`- **Outcome:** ${s.outcome || '(belum dinilai)'}`);
    lines.push(
      `- **Defect / Retest:** ${s.defectRef || '-'} / ${s.retest || '-'}`,
    );
    lines.push(`- **Pemilik keputusan:** ${s.decisionOwner}`);
    lines.push(`- **Batas privasi:** ${s.privacyLimitations}`);
    lines.push(`- **Label status:** ${s.statusLabel}`);
    lines.push('');
  }
  return lines.join('\n');
}

function renderPrerequisites(prereqs: Prerequisite[]): string {
  const lines = [
    '| ID | P24 / Roadmap | Pemilik | Status | Prasyarat | Aktivasi |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const p of prereqs) {
    lines.push(
      `| ${p.id} | ${p.acceptanceIds.join(', ')} / ${p.roadmapIds.join(', ')} | ${p.owner} | ${p.status} | ${p.title} | ${p.activationCondition} |`,
    );
  }
  return lines.join('\n');
}

export function renderMarkdown(
  bundle: UatBundle,
  coverage: readonly P24CoverageRow[],
  acceptanceCoverage: readonly string[],
): string {
  const student = bundle.student.scenarios;
  const lecturer = bundle.lecturer.scenarios;
  const prereqs = bundle.researcher.prerequisites;
  const lines = [
    '# Run 6A — P24 UAT Preparation Plan',
    '',
    '> Status: `PREPARATION_ONLY_NO_PARTICIPANT_UAT` | Branch: `validation-r6-uat` | Worktree: `Run6A-UAT`',
    '> Strict offline: no external network, real UAT, real participant data, provider calls, Docker, database or browser.',
    '> Prepared documents and scenarios are `PROPOSED`; journeys are `NOT_RUN_OFFLINE`; Run 6B prerequisites remain `OPEN` / `BLOCKED_EXTERNAL_DECISION`.',
    '',
    '## 1. Purpose, scope and boundaries',
    '',
    '- Prepare the complete synthetic-only UAT package for P24 (UAT preparation) ahead of Run 6B.',
    '- Cover A01-A20 with a single traceable acceptance matrix, participant-facing scripts in Indonesian, operator handoff, and researcher approval gates.',
    '- No academic rubric, threshold, score, participant feedback, signature, or approval is invented or simulated.',
    '- Voice recording persistence and transcript persistence remain disabled; no real participant processing before approval.',
    '- Run 6B executes this package only after M0 compiles `docs/feature/release-validation/run-6a/run-6b-prerequisites.md` and all blocking gates clear.',
    '',
    '## 1.1 Versioned environment and release-candidate identification (A02)',
    '',
    '| Field | Value (blank until Run 6B) | Owner | Status |',
    '| --- | --- | --- | --- |',
    '| Release candidate / build ID | | Technical Operator | OPEN |',
    '| Environment identity, version and seed hash | | Technical Operator | OPEN |',
    '| Content/config version binding | | Technical Operator | OPEN |',
    '| Provider mode and quota ceiling | | Technical Operator | OPEN |',
    '',
    '## 1.2 Physical-device and browser checklist (A17)',
    '',
    'See `uat-operator.md` "Physical-device and browser checklist" (`DEV-M01..M03`, `DEV-D01..D03`) for the prepared mobile/desktop matrix with blank Run 6B device, browser and result fields; all rows are `PREPARED_NOT_EXECUTED`. Run 6A executed no physical device, browser or accessibility check.',
    '',
    '## 1.3 Entry and exit criteria (A01)',
    '',
    '- Entry: approved synthetic accounts, sealed RC/environment identity, UAT-RS-01..UAT-RS-09 gates owned by Researcher and Technical Operator, and confirmed privacy/consent decision (O-12); no real participant processing before approval.',
    '- Exit: all executed scenarios recorded with sanitized evidence, release-blocking incidents resolved and retested via `uat-operator.md` (`INC-001`/`INC-002`, 6-step retest procedure), and `SO-01..SO-04` sign-off templates completed by the named owners; no approval or score is invented in Run 6A.',
    '',
    '## 2. Source hierarchy and authoritative references',
    '',
    '| Area | Reference |',
    '| --- | --- |',
    '| Product behavior and acceptance | `docs/REQUIREMENTS.md`, `docs/sitemap.yaml` |',
    '| UI/UX and bilingual presentation | `docs/DESIGN.md` |',
    '| Stack, privacy and deployment | `docs/ARCHITECTURE.md`, `docs/REQUIREMENTS.md` (§8 Research Data and Privacy, BR-006), `docs/DEPLOYMENT.md` |',
    '| Academic reconciliation and source gaps | `ADR-043`, `docs/academic/`, `docs/feature/conversation/run-3/academic-decisions.md` |',
    '| Prior offline engineering evidence | `docs/feature/conversation/run-2-1/acceptance.md`, `docs/feature/conversation/run-3/acceptance.md`, `docs/feature/conversation/run-3/report.md` |',
    '| Testing policy | `docs/TEST_STRATEGY.md` §9.1 |',
    '',
    '## 3. A01-A20 acceptance matrix',
    '',
    '| ID | Area | Requirement | Acceptance criteria | Evidence | Audience | Status | Owner |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const row of coverage) {
    lines.push(
      `| ${row.id} | ${row.area} | ${row.requirement} | ${row.acceptanceCriteria} | ${row.evidence} | ${row.audience} | ${row.status} | ${row.owner} |`,
    );
  }
  lines.push(
    '',
    `Coverage: ${acceptanceCoverage.length}/20 (${acceptanceCoverage[0]}..${acceptanceCoverage[acceptanceCoverage.length - 1]}); all rows are \`PROPOSED\`.`,
    '',
    '## 4. Participant-facing scripts (Bahasa Indonesia; English exercises)',
    '',
    `- Student: \`uat-student.md\` (${student.length} scenarios, UAT-ST-01..UAT-ST-${String(student.length).padStart(2, '0')}).`,
    `- Lecturer: \`uat-lecturer.md\` (${lecturer.length} scenarios, UAT-LC-01..UAT-LC-${String(lecturer.length).padStart(2, '0')}).`,
    `- Machine-readable execution sheet: \`uat-scenarios.csv\` (${student.length + lecturer.length} participant-facing rows, result columns blank).`,
    '- UI copy is Indonesian or English per active locale; exercise content stays English.',
    '',
    renderScenarioTable(student, 'Student'),
    '',
    renderScenarioTable(lecturer, 'Lecturer'),
    '',
    '## 5. Cross-audience offline journey matrix (J6-15..J6-20)',
    '',
    'See `uat-journeys.md`. All six journeys are `NOT_RUN_OFFLINE`; they specify Run 6B execution order, linked scenarios, expected result and evidence to capture, plus per-journey blank Actual/Evidence/Outcome/Defect/Retest result templates and the blank `SO-01..SO-04` sign-off template.',
    '',
    '## 6. Researcher and operator prerequisites',
    '',
    '- Researcher approvals and privacy gates: `uat-researcher.md` and `uat-operator.md`.',
    '- M0 compiles the final Run 6B prerequisite document (`docs/feature/release-validation/run-6a/run-6b-prerequisites.md`, M0-owned and present in Run 6A) from this plan plus `uat-operator.md` and `uat-researcher.md`.',
    '',
    renderPrerequisites(prereqs),
    '',
    '## 7. Privacy, safety and stop conditions',
    '',
  );
  for (const stop of bundle.researcher.stopConditions) lines.push(`- ${stop}`);
  lines.push(
    '',
    '## 8. Offline validation and regeneration',
    '',
    '- Source of truth: `scripts/validation/uat/data/*.json`, `scripts/validation/uat/coverage.ts`, `scripts/validation/uat/roadmap-trace.ts`, `scripts/validation/uat/journeys.ts`.',
    '- Full P01-P24 roadmap traceability: `uat-roadmap-traceability.csv` (24 rows generated from `roadmap-trace.ts`, no approval or execution claimed); `uat-acceptance-matrix.csv` holds P24-A01..A20 only.',
    '- `AI_PROVIDER_MODE=mock bun scripts/validation/uat/validate-package.ts` validates structure, A01-A20 coverage, audience isolation, synthetic markers and blank result columns.',
    '- `AI_PROVIDER_MODE=mock bun scripts/validation/uat/generate.ts` regenerates all H4 docs and CSVs, including `uat-roadmap-traceability.csv`.',
    '- `AI_PROVIDER_MODE=mock bun test tests/validation/uat` runs offline document, coverage, journey and validator tests.',
    '',
    '## 9. Handoff status',
    '',
    '- M0 compilation target: `docs/feature/release-validation/run-6a/run-6b-prerequisites.md` (M0-owned artifact present in Run 6A).',
    '- Not ready for live UAT until UAT-RS-01..UAT-RS-09 clear under the Run 6B operator and researcher owners.',
    '',
  );
  return lines.join('\n');
}

export function renderStudentMarkdown(student: Scenario[]): string {
  return [
    '# UAT Skenario Mahasiswa (Student) — Run 6A',
    '',
    '> Status: `PROPOSED` | Bahasa: Bahasa Indonesia | Konten latihan: English | Tidak ada data peserta nyata.',
    '> Jalankan hanya pada Run 6B setelah akun sintetis, lingkungan, dan persetujuan yang diperlukan tersedia.',
    '',
    renderScenarioTable(student, 'Student'),
    '',
    '## Detail skenario',
    '',
    renderScenarioDetail(student),
    '## Catatan pengisian hasil',
    '',
    '- Kolom Hasil aktual, Bukti, dan Outcome sengaja kosong pada Run 6A; isi hanya saat Run 6B berjalan dengan bukti tanpa data pribadi.',
    '- Jika rubric/formula belum disetujui, catat status `WITHHELD` atau `PENDING` sesuai perilaku aplikasi; jangan mengarang angka.',
    '- Jangan menyimpan rekaman suara mentah atau transkrip peserta dalam bukti.',
    '',
  ].join('\n');
}

export function renderLecturerMarkdown(lecturer: Scenario[]): string {
  return [
    '# UAT Skenario Dosen (Lecturer) — Run 6A',
    '',
    '> Status: `PROPOSED` | Bahasa: Bahasa Indonesia | Konten latihan: English | Akun sintetis hanya.',
    '> Peran Lecturer tidak pernah diberikan melalui registrasi publik.',
    '',
    renderScenarioTable(lecturer, 'Lecturer'),
    '',
    '## Detail skenario',
    '',
    renderScenarioDetail(lecturer),
    '## Catatan pengisian hasil',
    '',
    '- Kolom Hasil aktual, Bukti, dan Outcome sengaja kosong pada Run 6A; isi hanya saat Run 6B berjalan.',
    '- Awali semua konten uji dengan `[UAT SYNTHETIC]` dan akhiran `<run_id>` agar mudah dibersihkan.',
    '- Jangan menaikkan peran Student ke Lecturer atau memakai data mahasiswa nyata.',
    '',
  ].join('\n');
}

export function renderResearcherMarkdown(bundle: UatBundle): string {
  const lines = [
    '# UAT Persetujuan Peneliti dan Prasyarat Akademik — Run 6A',
    '',
    '> Status: `BLOCKED_EXTERNAL_DECISION` untuk gerbang akademik/privasi utama | Tidak ada persetujuan yang direkayasa.',
    '> Sumber H4 untuk M0; dokumen kompilasi ada di `docs/feature/release-validation/run-6a/run-6b-prerequisites.md` (M0-owned artifact present in Run 6A).',
    '',
    '## Kependidikan, privasi, dan keputusan terbuka',
    '',
    renderPrerequisites(bundle.researcher.prerequisites),
    '',
    '## Rincian dampak dan aktivasi',
    '',
  ];
  for (const p of bundle.researcher.prerequisites) {
    lines.push(`### ${p.id} — ${p.title}`, '');
    lines.push(`- **Pemilik:** ${p.owner}`);
    lines.push(`- **Status:** ${p.status}`);
    lines.push(
      `- **Cakupan:** ${p.acceptanceIds.join(', ')} (${p.roadmapIds.join(', ')})`,
    );
    lines.push(`- **Referensi / keputusan:** ${p.evidenceOrDecision}`);
    lines.push(`- **Dampak:** ${p.impact}`);
    lines.push(`- **Kondisi aktivasi:** ${p.activationCondition}`);
    lines.push('');
  }
  lines.push('## Stop conditions', '');
  for (const stop of bundle.researcher.stopConditions) lines.push(`- ${stop}`);
  lines.push('', '## Triase defect', '');
  lines.push(
    `- **Release-blocking:** ${bundle.researcher.defectTriage.releaseBlocking.join('; ')}.`,
  );
  lines.push(
    `- **Non-blocking tercatat:** ${bundle.researcher.defectTriage.nonBlockingWithLog.join('; ')}.`,
  );
  lines.push(`- **Eskalasi:** ${bundle.researcher.defectTriage.escalation}`);
  lines.push('', '## Batas tanda tangan', '');
  for (const blocker of bundle.researcher.signoffBlockers)
    lines.push(`- ${blocker}`);
  lines.push('');
  return lines.join('\n');
}
