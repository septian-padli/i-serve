export const P24_ACCEPTANCE_IDS = Object.freeze([
  'P24-A01',
  'P24-A02',
  'P24-A03',
  'P24-A04',
  'P24-A05',
  'P24-A06',
  'P24-A07',
  'P24-A08',
  'P24-A09',
  'P24-A10',
  'P24-A11',
  'P24-A12',
  'P24-A13',
  'P24-A14',
  'P24-A15',
  'P24-A16',
  'P24-A17',
  'P24-A18',
  'P24-A19',
  'P24-A20',
] as const);
export type P24CoverageRow = {
  readonly id: string;
  readonly area: string;
  readonly requirement: string;
  readonly acceptanceCriteria: string;
  readonly evidence: string;
  readonly audience: 'STUDENT' | 'LECTURER' | 'MIXED' | 'ISOLATION';
  readonly scenarioIds: readonly string[];
  readonly prerequisiteIds: readonly string[];
  readonly status: 'PROPOSED';
  readonly owner: string;
};
export const P24_UAT_COVERAGE: readonly P24CoverageRow[] = [
  {
    id: 'P24-A01',
    area: 'UAT scope and entry criteria',
    requirement: 'UAT scope and entry criteria',
    acceptanceCriteria:
      'uat-plan.md states synthetic-only preparation, A01-A20 matrix, scope, open gates and Run 6B handoff',
    evidence: 'uat-plan.md; uat-acceptance-matrix.csv; UAT-RS-04; UAT-RS-06',
    audience: 'ISOLATION',
    scenarioIds: [],
    prerequisiteIds: ['UAT-RS-04', 'UAT-RS-06'],
    status: 'PROPOSED',
    owner: 'H4 / Technical Operator',
  },
  {
    id: 'P24-A02',
    area: 'Versioned environment and release-candidate identification',
    requirement: 'Versioned environment and release-candidate identification',
    acceptanceCriteria:
      'Operator records build/version ID, environment identity and release candidate before Run 6B',
    evidence:
      'uat-plan.md §1.1; uat-operator.md (Versioned environment and release-candidate record); validate-package.ts; UAT-RS-04; UAT-RS-06',
    audience: 'ISOLATION',
    scenarioIds: [],
    prerequisiteIds: ['UAT-RS-04', 'UAT-RS-06'],
    status: 'PROPOSED',
    owner: 'Technical Operator',
  },
  {
    id: 'P24-A03',
    area: 'Artificial test account requirements',
    requirement: 'Artificial Student and Lecturer test accounts',
    acceptanceCriteria:
      'Synthetic accounts provisioned; no real participant identity or public Lecturer escalation',
    evidence:
      'uat-plan.md §1.3; uat-operator.md; UAT-ST-01; UAT-LC-01; UAT-LC-05; UAT-RS-06',
    audience: 'MIXED',
    scenarioIds: ['UAT-ST-01', 'UAT-LC-01', 'UAT-LC-05'],
    prerequisiteIds: ['UAT-RS-06'],
    status: 'PROPOSED',
    owner: 'Technical Operator',
  },
  {
    id: 'P24-A04',
    area: 'Student invitation and authentication journey',
    requirement:
      'Student invitation, verification, login, logout and password recovery',
    acceptanceCriteria:
      'Synthetic Student completes invite/verify/login/logout/recovery without role escalation',
    evidence: 'UAT-ST-01; uat-student.md; UAT-RS-06',
    audience: 'MIXED',
    scenarioIds: ['UAT-ST-01'],
    prerequisiteIds: ['UAT-RS-06'],
    status: 'PROPOSED',
    owner: 'Technical Operator',
  },
  {
    id: 'P24-A05',
    area: 'Learning catalog and scenario discovery',
    requirement: 'Published Unit -> Scenario -> optional activities visibility',
    acceptanceCriteria:
      'Draft/invalid content absent from Student catalog; published content opens with valid readiness',
    evidence: 'UAT-ST-02; uat-student.md; UAT-RS-08',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-02'],
    prerequisiteIds: ['UAT-RS-08'],
    status: 'PROPOSED',
    owner: 'Lecturer / Researcher',
  },
  {
    id: 'P24-A06',
    area: 'Meet the Guest normal completion',
    requirement:
      'Briefing, microphone readiness, live conversation, objective lifecycle and post-session assessment',
    acceptanceCriteria:
      'Terminal outcome recorded once; withheld/pending stays non-scored while approvals are open',
    evidence: 'UAT-ST-03; uat-student.md; UAT-RS-01; UAT-RS-04',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-03'],
    prerequisiteIds: ['UAT-RS-01', 'UAT-RS-04'],
    status: 'PROPOSED',
    owner: 'Researcher / Technical Operator',
  },
  {
    id: 'P24-A07',
    area: 'Meet the Guest alternative resolution and manual completion',
    requirement: 'Eligible alternative resolution and manual finish semantics',
    acceptanceCriteria:
      'Eligible resolutions recorded once; cancelled session does not unlock downstream activity',
    evidence: 'UAT-ST-04; uat-student.md; UAT-RS-03',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-04'],
    prerequisiteIds: ['UAT-RS-03'],
    status: 'PROPOSED',
    owner: 'Researcher',
  },
  {
    id: 'P24-A08',
    area: 'Microphone denial, recovery and interruption',
    requirement: 'Permission denial, recovery and barge-in handling',
    acceptanceCriteria:
      'Denied permission gives recovery guidance; no fabricated score from failed audio',
    evidence: 'UAT-ST-05; uat-student.md; UAT-RS-09',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-05'],
    prerequisiteIds: ['UAT-RS-09'],
    status: 'PROPOSED',
    owner: 'Technical Operator / Researcher',
  },
  {
    id: 'P24-A09',
    area: 'Conversation reconnect and timeout',
    requirement:
      'Session reconnect, inactivity/duration timeout and pending assessment recovery',
    acceptanceCriteria:
      'Reconnect restores state without duplicate progress; timeout terminates once without fabricated score',
    evidence: 'UAT-ST-06; uat-student.md; UAT-RS-06; UAT-RS-07',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-06'],
    prerequisiteIds: ['UAT-RS-06', 'UAT-RS-07'],
    status: 'PROPOSED',
    owner: 'Technical Operator / Researcher',
  },
  {
    id: 'P24-A10',
    area: 'Catch the Point mixed-answer journey',
    requirement:
      'Five unique eligible questions, mixed Boolean/audio answers, post-completion assessment',
    acceptanceCriteria:
      'False correct not missing; incorrect false not speech penalty; withheld when formula unapproved',
    evidence: 'UAT-ST-07; uat-student.md; UAT-RS-01; UAT-RS-02',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-07'],
    prerequisiteIds: ['UAT-RS-01', 'UAT-RS-02'],
    status: 'PROPOSED',
    owner: 'Researcher / Technical Operator',
  },
  {
    id: 'P24-A11',
    area: 'Contextual eligibility and insufficient-question handling subject to approved mappings',
    requirement:
      'Server-side evidence-derived eligibility and explicit insufficient-candidate state',
    acceptanceCriteria:
      'Invalidated facts excluded; client claims rejected; no partial package when fewer than five eligible',
    evidence: 'UAT-ST-08; uat-student.md; UAT-RS-03',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-08'],
    prerequisiteIds: ['UAT-RS-03'],
    status: 'PROPOSED',
    owner: 'Researcher',
  },
  {
    id: 'P24-A12',
    area: 'Language Boost item attempts, retry and result handling',
    requirement:
      'Reference-text pronunciation, approved retry rules, independent session score',
    acceptanceCriteria:
      'Invalid/silent audio never scored as academic zero; unrelated activity scores unchanged',
    evidence: 'UAT-ST-09; uat-student.md; UAT-RS-01; UAT-RS-02',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-09'],
    prerequisiteIds: ['UAT-RS-01', 'UAT-RS-02'],
    status: 'PROPOSED',
    owner: 'Researcher / Technical Operator',
  },
  {
    id: 'P24-A13',
    area: 'Student results, history and withheld states',
    requirement:
      'History list, per-activity detail, withheld/pending/failed/cancelled states, cross-account isolation',
    acceptanceCriteria:
      'No combined score; own results only; version and status visible',
    evidence: 'UAT-ST-10; uat-student.md; UAT-RS-01; UAT-RS-04',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-10'],
    prerequisiteIds: ['UAT-RS-01', 'UAT-RS-04'],
    status: 'PROPOSED',
    owner: 'Researcher / Technical Operator',
  },
  {
    id: 'P24-A14',
    area: 'Lecturer monitoring and authorized result inspection',
    requirement:
      'Dashboard, unit/scenario statistics, user history and authorized session result detail',
    acceptanceCriteria:
      'Only assigned/owned records visible; cross-student or Student-role access denied; no combined scores',
    evidence: 'UAT-LC-02; UAT-LC-03; UAT-LC-04; uat-lecturer.md; UAT-RS-06',
    audience: 'LECTURER',
    scenarioIds: ['UAT-LC-02', 'UAT-LC-03', 'UAT-LC-04'],
    prerequisiteIds: ['UAT-RS-06'],
    status: 'PROPOSED',
    owner: 'Lecturer / Technical Operator',
  },
  {
    id: 'P24-A15',
    area: 'Research export authorization and privacy boundaries',
    requirement:
      'Export authorization, de-identification, voice/transcript prohibition and stop conditions',
    acceptanceCriteria:
      'Unauthorized export denied; no voice recording or transcript persistence; privacy gate stays OPEN',
    evidence:
      'UAT-LC-06; UAT-RS-04; UAT-RS-05; UAT-RS-09; uat-researcher.md; uat-operator.md',
    audience: 'LECTURER',
    scenarioIds: ['UAT-LC-06'],
    prerequisiteIds: ['UAT-RS-04', 'UAT-RS-05', 'UAT-RS-09'],
    status: 'PROPOSED',
    owner: 'Researcher / Ethics-Privacy owner',
  },
  {
    id: 'P24-A16',
    area: 'Indonesian and English UX',
    requirement: 'Bilingual UI consistency with English exercise content',
    acceptanceCriteria:
      'Locale switch updates UI labels/messages; reference text and questions stay English at 320px and 200% zoom',
    evidence: 'UAT-ST-11; uat-student.md; UAT-RS-09',
    audience: 'STUDENT',
    scenarioIds: ['UAT-ST-11'],
    prerequisiteIds: ['UAT-RS-09'],
    status: 'PROPOSED',
    owner: 'Technical Operator',
  },
  {
    id: 'P24-A17',
    area: 'Mobile and desktop physical-device checklist',
    requirement:
      'Prepared physical-device and browser checklist (not executed offline)',
    acceptanceCriteria:
      'Device/browser matrix (DEV-M01..M03, DEV-D01..D03) recorded PREPARED_NOT_EXECUTED; no claimed device validation',
    evidence:
      'uat-operator.md (Physical-device and browser checklist, DEV-M01..M03 and DEV-D01..D03, blank until Run 6B); uat-plan.md §1.2; UAT-RS-06; UAT-RS-09',
    audience: 'ISOLATION',
    scenarioIds: [],
    prerequisiteIds: ['UAT-RS-06', 'UAT-RS-09'],
    status: 'PROPOSED',
    owner: 'Technical Operator',
  },
  {
    id: 'P24-A18',
    area: 'Incident reporting, defect severity and retest procedure',
    requirement:
      'Incident capture, severity classification, escalation and retest workflow',
    acceptanceCriteria:
      'Incident register (INC-001/INC-002), severity rules, escalation path and 6-step retest procedure defined; no executed incident or retest',
    evidence:
      'uat-operator.md (Incident register template and Retest procedure); uat-researcher.md; uat-plan.md §1.3; uat-scenarios.csv; UAT-RS-01; UAT-RS-02; UAT-RS-03; UAT-RS-04; UAT-RS-05; UAT-RS-07; UAT-RS-08',
    audience: 'ISOLATION',
    scenarioIds: [],
    prerequisiteIds: [
      'UAT-RS-01',
      'UAT-RS-02',
      'UAT-RS-03',
      'UAT-RS-04',
      'UAT-RS-05',
      'UAT-RS-07',
      'UAT-RS-08',
    ],
    status: 'PROPOSED',
    owner: 'Technical Operator / Researcher',
  },
  {
    id: 'P24-A19',
    area: 'UAT evidence collection and sign-off templates',
    requirement:
      'Evidence capture contract and sign-off templates with blank result/decision fields',
    acceptanceCriteria:
      'Scenario CSV and journey templates have blank Actual/Evidence/Outcome/Defect/Retest; SO-01..SO-04 sign-off template blank; no fabricated feedback or signature',
    evidence:
      'uat-scenarios.csv; uat-journeys.md (Run 6B result template and Sign-off template); uat-operator.md (Sign-off template SO-01..SO-04); validate-package.ts; UAT-RS-04; UAT-RS-06; UAT-RS-07; UAT-RS-08; UAT-RS-09',
    audience: 'ISOLATION',
    scenarioIds: [],
    prerequisiteIds: [
      'UAT-RS-04',
      'UAT-RS-06',
      'UAT-RS-07',
      'UAT-RS-08',
      'UAT-RS-09',
    ],
    status: 'PROPOSED',
    owner: 'Technical Operator',
  },
  {
    id: 'P24-A20',
    area: 'Traceability matrix covering P01-P24',
    requirement:
      'Full P01-P24 roadmap traceability with accurate OPEN/BLOCKED status',
    acceptanceCriteria:
      'uat-roadmap-traceability.csv tracks P01..P24 with status and evidence, matching roadmap-trace.ts; uat-acceptance-matrix.csv tracks P24-A01..A20; validator and coverage tests enforce full coverage without approval claims',
    evidence:
      'uat-roadmap-traceability.csv; uat-acceptance-matrix.csv (P24-A01..A20); validate-package.ts; coverage.ts; coverage.test.ts; UAT-RS-08',
    audience: 'ISOLATION',
    scenarioIds: [],
    prerequisiteIds: ['UAT-RS-08'],
    status: 'PROPOSED',
    owner: 'H4 / M0',
  },
];
