import type { UiLocale } from '@/lib/ui/types';
import {
  getDashboardCommonCopy,
  type DashboardCommonCopy,
} from './dashboard-copy';
import { DEFAULT_TIME_ZONE, TIME_ZONE_LABELS } from '@/lib/time-zone';

export interface LecturerDashboardCopy {
  common: DashboardCommonCopy;
  lecturer: {
    pageTitle: string;
    welcomePrefix: string;
    welcomeSubtitle: string;
    manageLearningAction: string;
    manageUsersAction: string;
    viewResultsAction: string;
    overallTitle: string;
    overallDescription: string;
    calculatedAtLabel: string;
    participatingStudentsLabel: string;
    completedInteractionsLabel: string;
    catalogReadinessLabel: string;
    ofActiveStudentsHelper: (activeStudents: number) => string;
    completedInteractionsHelper: (
      completed: number,
      ratePercent: number,
    ) => string;
    nonScoredHelper: (nonScored: number) => string;
    catalogReadinessHelper: (
      publishedUnits: number,
      totalUnits: number,
      publishedScenarios: number,
      activeBanners: number,
    ) => string;
    trendTitle: string;
    trendDescription: string;
    trendSessionsAxisLabel: string;
    trendEmptyLabel: string;
    trendChartAriaLabel: string;
    trendTruncatedNotice: (returned: number, total: number) => string;
    outcomeTitle: string;
    outcomeDescription: string;
    outcomeTotalLabel: string;
    outcomeChartAriaLabel: string;
    outcomeNonScoredNote: string;
    outcomeSegments: {
      scored: string;
      pending: string;
      withheld: string;
      failedOrCancelled: string;
      otherUnscored: string;
    };
    activityStatsTitle: string;
    activityStatsDescription: string;
    scoredRatioLabel: (scored: number, total: number) => string;
    scoreDefinitionsLabel: string;
    practiceSeriesLabel: string;
    practiceSeriesSuffix: string;
    noComparableScoresLabel: string;
    scoreComparisonTitle: string;
    scoreComparisonDescription: string;
    scoreScalePrefix: string;
    scoreComparisonAriaLabel: string;
    scoreComparisonEmptyLabel: string;
    cefrTitle: string;
    cefrDescription: string;
    cefrChartAriaLabel: string;
    cefrEmptyLabel: string;
    workspaceTitle: string;
    workspaceDescription: string;
    workspaceMetrics: {
      activeStudents: string;
      inactiveStudents: string;
      activeLecturers: string;
      pendingInvitations: string;
      publishedUnits: string;
      draftUnits: string;
      publishedScenarios: string;
      draftScenarios: string;
      activeBanners: string;
    };
    unitChartTitle: string;
    unitChartDescription: string;
    unitChartAriaLabel: string;
    unitChartEmptyLabel: string;
    unitChartTopNote: string;
    monitoringTitle: string;
    monitoringDescription: string;
    unitsTabLabel: string;
    participantsTabLabel: string;
    unitStatsTitle: string;
    unitStatsDescription: string;
    manageUnitAction: string;
    studentStatsTitle: string;
    studentStatsDescription: string;
    inspectUserAction: string;
    recentTitle: string;
    recentDescription: string;
    inspectResultAction: string;
    columns: {
      participant: string;
      unit: string;
      status: string;
      scenarios: string;
      sessions: string;
      conversation: string;
      activity: string;
      vocabFocus: string;
      nonScored: string;
      lastActivity: string;
      outcome: string;
      action: string;
    };
    emptyTitle: string;
    emptyDescription: string;
    loadingLabel: string;
    errorTitle: string;
    errorDescription: string;
    periodFilterTitle: string;
    periodPresets: {
      all: string;
      '7d': string;
      '30d': string;
    };
    periodFromLabel: string;
    periodToLabel: string;
    periodNote: string;
    clearPeriodAction: string;
    activePeriodLabel: string;
    allTimePeriodLabel: string;
    unitCatalogScopeNote: string;
    boundedTableNotice: (returned: number, total: number) => string;
    recentLimitedNotice: (shown: number, total: number) => string;
  };
}

const LECTURER_COPY: Record<UiLocale, LecturerDashboardCopy['lecturer']> = {
  en: {
    pageTitle: 'Lecturer Dashboard',
    welcomePrefix: 'Signed in as',
    welcomeSubtitle:
      'Pilot monitoring overview for Beyond the Menu across learning units, participants, and independent speaking activities.',
    manageLearningAction: 'Manage units',
    manageUsersAction: 'Users',
    viewResultsAction: 'Open results',
    overallTitle: 'Pilot session volume',
    overallDescription:
      'Session counts and outcome states across persisted records, keeping non-scored attempts distinct from zero.',
    calculatedAtLabel: 'Calculated at',
    participatingStudentsLabel: 'Participating students',
    completedInteractionsLabel: 'Completed interactions',
    catalogReadinessLabel: 'Published units',
    ofActiveStudentsHelper: (activeStudents) =>
      `of ${activeStudents} active student accounts`,
    completedInteractionsHelper: (completed, ratePercent) =>
      `${completed} completed interactions (${ratePercent}%)`,
    nonScoredHelper: (nonScored) => `${nonScored} non-scored · distinct from 0`,
    catalogReadinessHelper: (
      publishedUnits,
      totalUnits,
      publishedScenarios,
      activeBanners,
    ) =>
      `${publishedUnits}/${totalUnits} units · ${publishedScenarios} live scenarios · ${activeBanners} active banners`,
    trendTitle: 'Daily session trend',
    trendDescription:
      'Daily ({zone}) practice volume split across the three independent speaking activities.',
    trendSessionsAxisLabel: 'Sessions',
    trendEmptyLabel: 'No daily session data in this reporting period.',
    trendChartAriaLabel:
      'Stacked bar chart showing daily sessions by speaking activity in {zone}',
    trendTruncatedNotice: (returned, total) =>
      `Showing the latest ${returned} of ${total} {zone} days in this period.`,
    outcomeTitle: 'Session & assessment outcomes',
    outcomeDescription:
      'Outcome distribution separating assessed scores from pending, withheld, and failed attempts.',
    outcomeTotalLabel: 'sessions',
    outcomeChartAriaLabel:
      'Donut chart showing session outcome distribution across scored, pending, withheld, and failed or cancelled attempts',
    outcomeNonScoredNote:
      'Pending, withheld (NE), failed, and cancelled attempts are never treated as numeric zero scores.',
    outcomeSegments: {
      scored: 'Assessed & scored',
      pending: 'Pending / processing',
      withheld: 'Withheld (NE)',
      failedOrCancelled: 'Failed / cancelled',
      otherUnscored: 'Unassessed / other',
    },
    activityStatsTitle: 'Independent activity statistics',
    activityStatsDescription:
      'Each speaking activity reports its own eligible records without a combined academic score.',
    scoredRatioLabel: (scored, total) =>
      `${scored} of ${total} sessions scored`,
    scoreDefinitionsLabel: 'Comparable score definitions',
    practiceSeriesLabel: 'Practice series',
    practiceSeriesSuffix: ' (practice)',
    noComparableScoresLabel: 'No comparable score definitions available',
    scoreComparisonTitle: 'Comparable score series',
    scoreComparisonDescription:
      'Mean scores grouped strictly by rubric key and scale so incompatible rubrics are never merged.',
    scoreScalePrefix: 'Scale',
    scoreComparisonAriaLabel:
      'Bar chart showing average score per comparable rubric series',
    scoreComparisonEmptyLabel:
      'No scored rubric series available in this reporting period.',
    cefrTitle: 'CEFR estimate distribution',
    cefrDescription:
      'Completed assessments with a persisted CEFR estimate across A1–C2 levels.',
    cefrChartAriaLabel:
      'Stacked bar chart showing completed assessments by CEFR level and activity',
    cefrEmptyLabel:
      'No CEFR level estimates recorded in this reporting period.',
    workspaceTitle: 'Workspace capacity',
    workspaceDescription:
      'Current persisted accounts, invitations, catalog readiness, and student banners (independent of reporting period).',
    workspaceMetrics: {
      activeStudents: 'Active students',
      inactiveStudents: 'Inactive students',
      activeLecturers: 'Active lecturers',
      pendingInvitations: 'Pending invitations',
      publishedUnits: 'Published units',
      draftUnits: 'Draft units',
      publishedScenarios: 'Published scenarios',
      draftScenarios: 'Draft scenarios',
      activeBanners: 'Active banners',
    },
    unitChartTitle: 'Activity by learning unit',
    unitChartDescription:
      'Session volume across Beyond the Menu units broken down by speaking activity.',
    unitChartAriaLabel:
      'Horizontal stacked bar chart showing session counts per learning unit by activity',
    unitChartEmptyLabel:
      'No unit session activity recorded in this reporting period.',
    unitChartTopNote: 'Showing up to the top 8 units by session count.',
    monitoringTitle: 'Unit & participant monitoring',
    monitoringDescription:
      'Inspect unit publication readiness and non-personal participant activity counts.',
    unitsTabLabel: 'Learning units',
    participantsTabLabel: 'Participants',
    unitStatsTitle: 'Learning units and readiness',
    unitStatsDescription:
      'Current Beyond the Menu units, publication states, and recorded session counts.',
    manageUnitAction: 'Manage',
    studentStatsTitle: 'Participant summary',
    studentStatsDescription:
      'Non-personal participant activity counts across the three independent speaking activities.',
    inspectUserAction: 'Inspect',
    recentTitle: 'Recent pilot attempts',
    recentDescription:
      'Latest student sessions showing distinct interaction and assessment statuses.',
    inspectResultAction: 'Inspect result',
    columns: {
      participant: 'Participant',
      unit: 'Unit',
      status: 'Status',
      scenarios: 'Scenarios',
      sessions: 'Sessions',
      conversation: 'Meet the Guest',
      activity: 'Catch the Point',
      vocabFocus: 'Language Boost',
      nonScored: 'Not scored',
      lastActivity: 'Last attempt',
      outcome: 'Independent outcome',
      action: 'Action',
    },
    emptyTitle: 'No pilot activity in this period',
    emptyDescription:
      'Participant summaries, charts, and recent attempts will appear here once sessions match the selected reporting period.',
    loadingLabel: 'Loading lecturer dashboard...',
    errorTitle: 'Unable to load lecturer dashboard',
    errorDescription:
      'A problem occurred while preparing the lecturer dashboard view. Try loading again.',
    periodFilterTitle: 'Reporting period',
    periodPresets: {
      all: 'All time',
      '7d': 'Last 7 days',
      '30d': 'Last 30 days',
    },
    periodFromLabel: 'From ({zone})',
    periodToLabel: 'To ({zone}, inclusive)',
    periodNote:
      '{zone} day boundaries apply to session trends, outcomes, and participant counts; catalog and workspace counts stay current.',
    clearPeriodAction: 'Clear',
    activePeriodLabel: 'Active period',
    allTimePeriodLabel: 'All time',
    unitCatalogScopeNote:
      'Unit rows and scenario counts reflect the current catalog; session counts follow the selected reporting period.',
    boundedTableNotice: (returned, total) =>
      `Showing ${returned} of ${total} rows. Open the full authorized list to view every record.`,
    recentLimitedNotice: (shown, total) =>
      `Showing the latest ${shown} of ${total} sessions in this reporting period.`,
  },
  id: {
    pageTitle: 'Dasbor Dosen',
    welcomePrefix: 'Masuk sebagai',
    welcomeSubtitle:
      'Ringkasan pemantauan pilot Beyond the Menu untuk unit pembelajaran, peserta, dan aktivitas berbicara independen.',
    manageLearningAction: 'Kelola unit',
    manageUsersAction: 'Pengguna',
    viewResultsAction: 'Buka hasil',
    overallTitle: 'Volume sesi pilot',
    overallDescription:
      'Jumlah sesi dan status hasil pada data tersimpan; sesi tanpa skor tetap dibedakan dari skor nol.',
    calculatedAtLabel: 'Dihitung pada',
    participatingStudentsLabel: 'Mahasiswa berpartisipasi',
    completedInteractionsLabel: 'Interaksi selesai',
    catalogReadinessLabel: 'Unit terbit',
    ofActiveStudentsHelper: (activeStudents) =>
      `dari ${activeStudents} akun mahasiswa aktif`,
    completedInteractionsHelper: (completed, ratePercent) =>
      `${completed} interaksi selesai (${ratePercent}%)`,
    nonScoredHelper: (nonScored) => `${nonScored} tanpa skor · terpisah dari 0`,
    catalogReadinessHelper: (
      publishedUnits,
      totalUnits,
      publishedScenarios,
      activeBanners,
    ) =>
      `${publishedUnits}/${totalUnits} unit · ${publishedScenarios} skenario terbit · ${activeBanners} banner aktif`,
    trendTitle: 'Tren sesi harian',
    trendDescription:
      'Volume latihan harian ({zone}) yang dipisah pada tiga aktivitas berbicara independen.',
    trendSessionsAxisLabel: 'Sesi',
    trendEmptyLabel: 'Belum ada data sesi harian pada periode laporan ini.',
    trendChartAriaLabel:
      'Diagram batang bertumpuk jumlah sesi harian per aktivitas berbicara dalam {zone}',
    trendTruncatedNotice: (returned, total) =>
      `Menampilkan ${returned} hari {zone} terbaru dari total ${total} hari pada periode ini.`,
    outcomeTitle: 'Status sesi & penilaian',
    outcomeDescription:
      'Komposisi hasil yang memisahkan sesi ternilai dari menunggu, ditahan, dan gagal.',
    outcomeTotalLabel: 'sesi',
    outcomeChartAriaLabel:
      'Diagram donat komposisi status sesi: ternilai, menunggu, ditahan (NE), dan gagal atau dibatalkan',
    outcomeNonScoredNote:
      'Sesi menunggu, ditahan (NE), gagal, atau dibatalkan tidak pernah dihitung sebagai skor nol.',
    outcomeSegments: {
      scored: 'Ternilai & berskor',
      pending: 'Menunggu / diproses',
      withheld: 'Ditahan (NE)',
      failedOrCancelled: 'Gagal / dibatalkan',
      otherUnscored: 'Belum dinilai / lainnya',
    },
    activityStatsTitle: 'Statistik per aktivitas (independen)',
    activityStatsDescription:
      'Setiap aktivitas berbicara menampilkan catatan yang memenuhi syarat tanpa skor gabungan.',
    scoredRatioLabel: (scored, total) => `${scored} dari ${total} sesi berskor`,
    scoreDefinitionsLabel: 'Definisi skor yang sebanding',
    practiceSeriesLabel: 'Seri latihan',
    practiceSeriesSuffix: ' (latihan)',
    noComparableScoresLabel: 'Belum ada definisi skor yang sebanding',
    scoreComparisonTitle: 'Perbandingan seri skor sebanding',
    scoreComparisonDescription:
      'Rata-rata skor dikelompokkan ketat menurut kunci rubrik dan skala agar rubrik berbeda tidak tercampur.',
    scoreScalePrefix: 'Skala',
    scoreComparisonAriaLabel:
      'Diagram batang rata-rata skor untuk setiap seri rubrik yang sebanding',
    scoreComparisonEmptyLabel:
      'Belum ada seri skor rubrik yang tercatat pada periode ini.',
    cefrTitle: 'Sebaran estimasi level CEFR',
    cefrDescription:
      'Penilaian selesai yang memiliki estimasi level CEFR tersimpan pada rentang A1–C2.',
    cefrChartAriaLabel:
      'Diagram batang bertumpuk jumlah penilaian selesai berdasarkan level CEFR dan aktivitas',
    cefrEmptyLabel:
      'Belum ada estimasi level CEFR yang tercatat pada periode ini.',
    workspaceTitle: 'Kapasitas ruang kerja',
    workspaceDescription:
      'Jumlah akun, undangan, kesiapan katalog, dan banner siswa saat ini (tidak bergantung periode laporan).',
    workspaceMetrics: {
      activeStudents: 'Mahasiswa aktif',
      inactiveStudents: 'Mahasiswa nonaktif',
      activeLecturers: 'Dosen aktif',
      pendingInvitations: 'Undangan tertunda',
      publishedUnits: 'Unit terbit',
      draftUnits: 'Unit draf',
      publishedScenarios: 'Skenario terbit',
      draftScenarios: 'Skenario draf',
      activeBanners: 'Banner aktif',
    },
    unitChartTitle: 'Aktivitas per unit pembelajaran',
    unitChartDescription:
      'Sebaran sesi pada unit Beyond the Menu berdasarkan jenis aktivitas berbicara.',
    unitChartAriaLabel:
      'Diagram batang horizontal bertumpuk jumlah sesi per unit pembelajaran',
    unitChartEmptyLabel:
      'Belum ada aktivitas sesi unit pada periode laporan ini.',
    unitChartTopNote:
      'Menampilkan hingga 8 unit teratas berdasarkan jumlah sesi.',
    monitoringTitle: 'Pemantauan unit & peserta',
    monitoringDescription:
      'Tinjau kesiapan terbit unit dan ringkasan aktivitas peserta non-pribadi.',
    unitsTabLabel: 'Unit pembelajaran',
    participantsTabLabel: 'Peserta',
    unitStatsTitle: 'Unit pembelajaran dan kesiapan',
    unitStatsDescription:
      'Unit Beyond the Menu, status terbit, dan jumlah sesi yang tercatat.',
    manageUnitAction: 'Kelola',
    studentStatsTitle: 'Ringkasan peserta',
    studentStatsDescription:
      'Jumlah aktivitas peserta non-pribadi pada tiga aktivitas berbicara yang terpisah.',
    inspectUserAction: 'Tinjau',
    recentTitle: 'Percobaan pilot terbaru',
    recentDescription:
      'Sesi mahasiswa terbaru dengan status interaksi dan penilaian yang terpisah.',
    inspectResultAction: 'Lihat detail',
    columns: {
      participant: 'Peserta',
      unit: 'Unit',
      status: 'Status',
      scenarios: 'Skenario',
      sessions: 'Sesi',
      conversation: 'Meet the Guest',
      activity: 'Catch the Point',
      vocabFocus: 'Language Boost',
      nonScored: 'Tanpa skor',
      lastActivity: 'Percobaan terakhir',
      outcome: 'Hasil independen',
      action: 'Tindakan',
    },
    emptyTitle: 'Belum ada aktivitas pada periode ini',
    emptyDescription:
      'Ringkasan peserta, grafik, dan percobaan terbaru akan tampil di sini setelah sesi cocok dengan periode yang dipilih.',
    loadingLabel: 'Memuat dasbor dosen...',
    errorTitle: 'Gagal memuat dasbor dosen',
    errorDescription:
      'Terjadi kendala saat menyiapkan tampilan dasbor dosen. Silakan coba lagi.',
    periodFilterTitle: 'Periode laporan',
    periodPresets: {
      all: 'Semua waktu',
      '7d': '7 hari terakhir',
      '30d': '30 hari terakhir',
    },
    periodFromLabel: 'Dari ({zone})',
    periodToLabel: 'Sampai ({zone}, inklusif)',
    periodNote:
      'Batas hari {zone} berlaku untuk tren sesi, status hasil, dan ringkasan peserta; kapasitas katalog & akun selalu terkini.',
    clearPeriodAction: 'Hapus',
    activePeriodLabel: 'Periode aktif',
    allTimePeriodLabel: 'Semua waktu',
    unitCatalogScopeNote:
      'Baris unit dan jumlah skenario mengikuti katalog saat ini; jumlah sesi mengikuti periode laporan yang dipilih.',
    boundedTableNotice: (returned, total) =>
      `Menampilkan ${returned} dari ${total} baris. Buka daftar lengkap yang berwenang untuk melihat seluruh catatan.`,
    recentLimitedNotice: (shown, total) =>
      `Menampilkan ${shown} sesi terbaru dari ${total} sesi pada periode laporan ini.`,
  },
};

export function getLecturerDashboardCopy(
  locale: UiLocale,
  zoneLabel: string = TIME_ZONE_LABELS[DEFAULT_TIME_ZONE],
): LecturerDashboardCopy {
  const copy = LECTURER_COPY[locale];
  const named = (text: string) => text.replaceAll('{zone}', zoneLabel);
  return {
    common: getDashboardCommonCopy(locale),
    lecturer: {
      ...copy,
      periodFromLabel: named(copy.periodFromLabel),
      periodToLabel: named(copy.periodToLabel),
      periodNote: named(copy.periodNote),
      trendDescription: named(copy.trendDescription),
      trendChartAriaLabel: named(copy.trendChartAriaLabel),
      trendTruncatedNotice: (returned, total) =>
        named(copy.trendTruncatedNotice(returned, total)),
    },
  };
}
