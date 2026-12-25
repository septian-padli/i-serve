export type RoadmapTraceRow = {
  readonly id: string;
  readonly area: string;
  readonly status: string;
  readonly evidenceOrDecision: string;
};
export const P01_TO_P24_TRACEABILITY: readonly RoadmapTraceRow[] = [
  {
    id: 'P01',
    area: 'Conversation completion safeguards',
    status: 'ALREADY_SATISFIED_OFFLINE',
    evidenceOrDecision: 'UAT-ST-03, UAT-ST-04; P24-A06, A07',
  },
  {
    id: 'P02',
    area: 'Speaking assessment',
    status: 'ALREADY_SATISFIED_OFFLINE',
    evidenceOrDecision: 'UAT-ST-10; P24-A12; P24-A10 mixed-answer boundary',
  },
  {
    id: 'P03',
    area: 'Azure Speech offline validation tooling',
    status: 'PREPARED_NOT_EXECUTED',
    evidenceOrDecision:
      'UAT-ST-05, UAT-ST-09; P24-A08, A12; real Azure accuracy pending',
  },
  {
    id: 'P04',
    area: 'Catch the Point mixed-answer distinctions',
    status: 'ALREADY_SATISFIED_OFFLINE',
    evidenceOrDecision:
      'UAT-ST-07; P24-A10; final formula BLOCKED_EXTERNAL_DECISION',
  },
  {
    id: 'P05',
    area: 'Vocabulary withholding/policy',
    status: 'ALREADY_SATISFIED_OFFLINE',
    evidenceOrDecision:
      'UAT-ST-09; P24-A12; academic policy BLOCKED_EXTERNAL_DECISION',
  },
  {
    id: 'P06',
    area: 'Golden calibration and oracle',
    status: 'ALREADY_SATISFIED_OFFLINE',
    evidenceOrDecision:
      'UAT-ST-07, UAT-ST-09; P24-A10, A12; human ratings pending',
  },
  {
    id: 'P07',
    area: 'AI readiness and config binding',
    status: 'ALREADY_SATISFIED_OFFLINE',
    evidenceOrDecision:
      'UAT-ST-03, UAT-ST-07; P24-A06, A10; real-provider pending',
  },
  {
    id: 'P08',
    area: 'Academic content readiness',
    status: 'PARTIALLY_VERIFIED_OFFLINE',
    evidenceOrDecision:
      'UAT-ST-02, UAT-LC-01; P24-A05; source gap and researcher decisions pending',
  },
  {
    id: 'P09',
    area: 'Learning audio',
    status: 'NOT_RUN',
    evidenceOrDecision:
      'UAT-ST-02, UAT-ST-03, UAT-ST-05, UAT-ST-07, UAT-ST-09; P24-A05; Run 5 dependency (P09 learning audio)',
  },
  {
    id: 'P10',
    area: 'Privacy, consent and data lifecycle',
    status: 'BLOCKED_EXTERNAL_DECISION',
    evidenceOrDecision: 'UAT-LC-06; P24-A15; UAT-RS-04, UAT-RS-05',
  },
  {
    id: 'P11',
    area: 'CSV export',
    status: 'NOT_RUN',
    evidenceOrDecision: 'UAT-LC-06; P24-A15; Run 4 dependency (P10/P11)',
  },
  {
    id: 'P12',
    area: 'Contextual draft restrictions',
    status: 'ALREADY_SATISFIED_OFFLINE',
    evidenceOrDecision: 'UAT-ST-08; P24-A11; mapping BLOCKED_EXTERNAL_DECISION',
  },
  {
    id: 'P13',
    area: 'Conversation resilience',
    status: 'NOT_RUN',
    evidenceOrDecision: 'UAT-ST-06; P24-A09; Run 5 dependency',
  },
  {
    id: 'P14',
    area: 'Worker recovery/reliability',
    status: 'ALREADY_SATISFIED_OFFLINE',
    evidenceOrDecision:
      'UAT-ST-03, UAT-ST-06; P24-A06, A09; P14 recovery boundary',
  },
  {
    id: 'P15',
    area: 'AI cost estimation and usage accounting',
    status: 'PREPARED_NOT_EXECUTED',
    evidenceOrDecision: 'UAT-RS-06; P24-A02; actual pricing UNCONFIGURED',
  },
  {
    id: 'P16',
    area: 'Student results',
    status: 'NOT_RUN',
    evidenceOrDecision: 'UAT-ST-10; P24-A13; Run 4 dependency',
  },
  {
    id: 'P17',
    area: 'Lecturer monitoring',
    status: 'NOT_RUN',
    evidenceOrDecision: 'UAT-LC-04, UAT-LC-06; P24-A14; Run 4 dependency (P17)',
  },
  {
    id: 'P18',
    area: 'Authentication',
    status: 'PARTIALLY_VERIFIED_OFFLINE',
    evidenceOrDecision: 'UAT-ST-01, UAT-LC-05; P24-A03, A04; Run 5 dependency',
  },
  {
    id: 'P19',
    area: 'Browser compatibility',
    status: 'NOT_RUN',
    evidenceOrDecision:
      'uat-operator.md device matrix; P24-A17; physical devices pending',
  },
  {
    id: 'P20',
    area: 'Backup and restoration',
    status: 'NOT_RUN',
    evidenceOrDecision: 'uat-operator.md; P24-A02, A18; Run 5 dependency',
  },
  {
    id: 'P21',
    area: 'Operational diagnostics',
    status: 'PARTIALLY_VERIFIED_OFFLINE',
    evidenceOrDecision: 'uat-operator.md; P24-A02, A18; Run 5 dependency',
  },
  {
    id: 'P22',
    area: 'UX and accessibility',
    status: 'NOT_RUN',
    evidenceOrDecision: 'UAT-ST-11; P24-A16, A17; Run 5 dependency',
  },
  {
    id: 'P23',
    area: 'Capacity and defensive readiness',
    status: 'PREPARED_NOT_EXECUTED',
    evidenceOrDecision: 'uat-operator.md; uat-researcher.md; P24-A02, A15, A18',
  },
  {
    id: 'P24',
    area: 'UAT preparation',
    status: 'PROPOSED',
    evidenceOrDecision:
      'uat-plan.md; uat-acceptance-matrix.csv; P24-A01..A20; Run 6B execution pending',
  },
];
