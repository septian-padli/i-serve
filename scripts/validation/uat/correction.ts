import { P24_UAT_COVERAGE, type P24CoverageRow } from './coverage';
import type { Scenario, UatBundle } from './validate-package';

export const MAPPING_CORRECTION_VERSION = 'run-6b-mapping-correction-v1';
export const MAPPING_CORRECTION_STATUS = 'PROPOSED_FOR_RUN_6B';

export const CANONICAL_SCENARIO_IDS = Object.freeze([
  'UAT-ST-01',
  'UAT-ST-02',
  'UAT-ST-03',
  'UAT-ST-04',
  'UAT-ST-05',
  'UAT-ST-06',
  'UAT-ST-07',
  'UAT-ST-08',
  'UAT-ST-09',
  'UAT-ST-10',
  'UAT-ST-11',
  'UAT-LC-01',
  'UAT-LC-02',
  'UAT-LC-03',
  'UAT-LC-04',
  'UAT-LC-05',
  'UAT-LC-06',
] as const);

export const CANONICAL_PREREQUISITE_IDS = Object.freeze([
  'UAT-RS-01',
  'UAT-RS-02',
  'UAT-RS-03',
  'UAT-RS-04',
  'UAT-RS-05',
  'UAT-RS-06',
  'UAT-RS-07',
  'UAT-RS-08',
  'UAT-RS-09',
] as const);

export const SCENARIO_ACCEPTANCE_CORRECTIONS: Readonly<
  Record<string, readonly string[]>
> = Object.freeze({
  'UAT-LC-02': Object.freeze(['P24-A05']),
  'UAT-LC-03': Object.freeze(['P24-A05']),
});

type CoverageCorrection = Partial<
  Pick<P24CoverageRow, 'audience' | 'evidence' | 'scenarioIds'>
>;

export const COVERAGE_CORRECTIONS: Readonly<
  Record<string, CoverageCorrection>
> = Object.freeze({
  'P24-A05': {
    audience: 'MIXED',
    evidence:
      'UAT-ST-02; UAT-LC-02; UAT-LC-03; uat-student.md; uat-lecturer.md; UAT-RS-08',
    scenarioIds: ['UAT-ST-02', 'UAT-LC-02', 'UAT-LC-03'],
  },
  'P24-A14': {
    evidence: 'UAT-LC-04; uat-lecturer.md; UAT-RS-06',
    scenarioIds: ['UAT-LC-04'],
  },
});

type ScenarioContentCorrection = {
  readonly objective?: string;
  readonly steps?: readonly string[];
  readonly expectedResult?: string;
};

export const SCENARIO_CONTENT_CORRECTIONS: Readonly<
  Record<string, ScenarioContentCorrection>
> = Object.freeze({
  'UAT-LC-04': {
    steps: [
      'Masuk sebagai Lecturer berwenang, buka /admin, /admin/learning, /admin/learning/[unitSlug]/scenarios/[scenarioSlug], dan /admin/users/[userSlug] untuk memantau aktivitas serta statistik Skenario/Unit.',
      'Lakukan authorized result inspection: buka /admin/results/[sessionSlug] untuk sesi sintetis Student A yang menjadi wewenang Lecturer dan periksa detail hasil serta status terminalnya.',
      'Amati pembaruan statistik setelah penilaian sesi selesai; pastikan tidak ada skor rekaan untuk hasil withheld/failed dan tidak ada agregasi nilai gabungan lintas aktivitas.',
      'Coba buka /admin/results/[sessionSlug] Student B di luar wewenang Lecturer dan dari akun Student A; periksa penolakan akses di server tanpa membocorkan data lintas akun.',
    ],
    expectedResult:
      'Monitoring dan authorized result inspection hanya menampilkan data yang diizinkan, konsisten dengan status terminal, tanpa skor rekaan untuk hasil withheld/failed; akses lintas akun dan peran Student ditolak di server; tidak ada agregasi nilai gabungan lintas aktivitas.',
  },
  'UAT-LC-06': {
    objective:
      'Verifikasi otorisasi ekspor data penelitian, de-identifikasi, penolakan ekspor tidak berwenang, dan batas privasi tanpa rekaman suara atau transkrip.',
    steps: [
      'Dengan akun Lecturer berwenang, ajukan ekspor CSV untuk sesi sintetis dalam wewenangnya dan periksa daftar kolom yang diizinkan serta de-identifikasi.',
      'Coba ekspor sesi di luar wewenang dengan akun Lecturer lain dan dengan akun Student; periksa penolakan otorisasi di server.',
      'Periksa berkas ekspor tidak memuat identitas pribadi mentah, rekaman suara, transkrip, atau konten latihan mentah; periksa tidak ada penyimpanan permanen voice/transcript.',
      'Picu stop condition privasi/otorisasi pada uji sintetis dan catat jalur eskalasi serta status gerbang OPEN/BLOCKED tanpa menyimpan berkas nyata atau tanda tangan rekaan.',
    ],
    expectedResult:
      'Hanya ekspor terotorisasi dan de-identifikasi yang berhasil; akses lintas wewenang dan peran Student ditolak di server; tidak ada voice recording atau transcript persistence; privacy gate tetap OPEN/BLOCKED sampai O-12 disetujui.',
  },
});

export const PROPOSED_SCOPE_EXTENSIONS = Object.freeze([
  {
    id: 'UAT-LC-07',
    kind: 'Scenario',
    status: 'PROPOSED_NOT_ACCEPTED',
    source: 'f269da4 (validation-r6-uat)',
    note: 'Separate research-export scenario; would change the canonical 17-scenario scope and require owner approval.',
  },
  {
    id: 'P24-A21',
    kind: 'Acceptance criterion',
    status: 'PROPOSED_NOT_ACCEPTED',
    source: 'f269da4 (validation-r6-uat)',
    note: 'Additional acceptance criterion beyond the canonical P24-A01..P24-A20 matrix; requires owner approval.',
  },
] as const);

export function buildCorrectedCoverage(): readonly P24CoverageRow[] {
  return P24_UAT_COVERAGE.map((row) => {
    const correction = COVERAGE_CORRECTIONS[row.id];
    if (!correction) return row;
    return {
      ...row,
      ...correction,
      scenarioIds: correction.scenarioIds ?? row.scenarioIds,
    };
  });
}

function applyScenarioCorrection(scenario: Scenario): Scenario {
  const acceptanceIds = SCENARIO_ACCEPTANCE_CORRECTIONS[scenario.id];
  const content = SCENARIO_CONTENT_CORRECTIONS[scenario.id];
  return {
    ...scenario,
    ...(acceptanceIds ? { acceptanceIds: [...acceptanceIds] } : {}),
    ...(content?.objective ? { objective: content.objective } : {}),
    ...(content?.steps ? { steps: [...content.steps] } : {}),
    ...(content?.expectedResult
      ? { expectedResult: content.expectedResult }
      : {}),
  };
}

export function applyMappingCorrection(bundle: UatBundle): UatBundle {
  return {
    student: {
      ...bundle.student,
      scenarios: bundle.student.scenarios.map(applyScenarioCorrection),
    },
    lecturer: {
      ...bundle.lecturer,
      scenarios: bundle.lecturer.scenarios.map(applyScenarioCorrection),
    },
    researcher: bundle.researcher,
  };
}
