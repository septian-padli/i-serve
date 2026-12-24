export type VerificationStatus =
  | 'PASS_OFFLINE'
  | 'FIXED_AND_VERIFIED_OFFLINE'
  | 'ALREADY_SATISFIED'
  | 'PARTIALLY_VERIFIED_OFFLINE'
  | 'PREPARED_NOT_EXECUTED'
  | 'BLOCKED_EXTERNAL_DECISION'
  | 'BLOCKED_ENVIRONMENT'
  | 'NOT_APPLICABLE'
  | 'NOT_RUN'
  | 'FAIL';

export const ALL_STATUSES: readonly VerificationStatus[] = [
  'PASS_OFFLINE',
  'FIXED_AND_VERIFIED_OFFLINE',
  'ALREADY_SATISFIED',
  'PARTIALLY_VERIFIED_OFFLINE',
  'PREPARED_NOT_EXECUTED',
  'BLOCKED_EXTERNAL_DECISION',
  'BLOCKED_ENVIRONMENT',
  'NOT_APPLICABLE',
  'NOT_RUN',
  'FAIL',
];

export interface CheckResult {
  id: string;
  title: string;
  status: VerificationStatus;
  evidence: string;
  detail: string;
  owner?: string;
}

export interface SpeechValidationReport {
  scope: 'P03-offline-speech-validation';
  mode: 'synthetic-offline-only';
  publicStatements: readonly string[];
  checks: readonly CheckResult[];
  summary: Record<VerificationStatus, number>;
  limitations: readonly string[];
}

const PUBLIC_STATEMENTS = [
  'No real Azure Speech API call, credential, endpoint, region or live provider response was used or printed.',
  'No real student voice recording, transcript, score or participant data was used, stored or transmitted.',
  'All fixtures are deterministic synthetic tones and synthetic provider responses.',
  'No academic validity, CEFR certification, pronunciation accuracy or production readiness is claimed.',
  'OPEN and BLOCKED decisions remain explicit; no unapproved rubric, threshold or score is invented.',
] as const;

function summarize(
  checks: readonly CheckResult[],
): Record<VerificationStatus, number> {
  const summary = Object.fromEntries(
    ALL_STATUSES.map((status) => [status, 0]),
  ) as Record<VerificationStatus, number>;
  for (const check of checks) summary[check.status] += 1;
  return summary;
}

export function buildReport(
  checks: readonly CheckResult[],
): SpeechValidationReport {
  return {
    scope: 'P03-offline-speech-validation',
    mode: 'synthetic-offline-only',
    publicStatements: PUBLIC_STATEMENTS,
    checks,
    summary: summarize(checks),
    limitations: [
      'A12: adapter-level replay immutability is verified offline; Vocab retry thresholds, max attempts and aggregation remain researcher BLOCKED (O-06), so retry-policy execution is PREPARED_NOT_EXECUTED.',
      'A19: future real-provider validation matrix is documented but not executed (PREPARED_NOT_EXECUTED).',
      'A20: Azure resource, region, locale, credentials, privacy/consent/retention decisions, rubric/CEFR calibration, Vocab thresholds and real pronunciation accuracy remain BLOCKED_ENVIRONMENT / OPEN (O-03, O-06, O-07/O-08, O-11/O-12).',
      'Synthetic checks do not prove real Azure pronunciation accuracy or academic validity.',
      'M0 must register tests/validation/speech/*.test.ts in scripts/test/fast-suite.ts; this harness does not edit shared files.',
    ],
  };
}

export function renderMarkdown(report: SpeechValidationReport): string {
  const lines: string[] = [
    '# Run 6A — P03 Offline Speech Validation Report',
    '',
    `Mode: \`${report.mode}\` | Scope: \`${report.scope}\``,
    '',
    '## Public statements',
    ...report.publicStatements.map((s) => `- ${s}`),
    '',
    '## A01–A20 status',
    '',
    '| ID | Status | Title | Evidence | Detail |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const check of report.checks) {
    lines.push(
      `| ${check.id} | ${check.status} | ${check.title} | ${check.evidence} | ${check.detail} |`,
    );
  }
  lines.push('', '## Summary', '');
  for (const [status, count] of Object.entries(report.summary)) {
    lines.push(`- ${status}: ${count}`);
  }
  lines.push('', '## Limitations and open gates', '');
  for (const limitation of report.limitations) {
    lines.push(`- ${limitation}`);
  }
  return `${lines.join('\n')}\n`;
}
