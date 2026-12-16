import type { UiLocale } from '@/lib/ui/types';
import {
  getDashboardCommonCopy,
  type DashboardCommonCopy,
} from './dashboard-copy';

export interface LecturerDashboardCopy {
  common: DashboardCommonCopy;
  lecturer: {
    pageTitle: string;
    welcomePrefix: string;
    welcomeSubtitle: string;
    quickActionsLabel: string;
    createUnitAction: string;
    manageLearningAction: string;
    manageUsersAction: string;
    viewResultsAction: string;
    settingsAction: string;
    overallTitle: string;
    overallDescription: string;
    calculatedAtLabel: string;
    participatingStudentsLabel: string;
    completedInteractionsLabel: string;
    activityStatsTitle: string;
    activityStatsDescription: string;
    scoreDefinitionsLabel: string;
    syntheticSeriesLabel: string;
    noComparableScoresLabel: string;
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
    quickActionsLabel: 'Lecturer workspace shortcuts',
    createUnitAction: 'Create unit',
    manageLearningAction: 'Manage units',
    manageUsersAction: 'Manage users',
    viewResultsAction: 'Open results',
    settingsAction: 'Account settings',
    overallTitle: 'Pilot session volume',
    overallDescription:
      'Session counts and outcome states across persisted records, keeping non-scored attempts distinct from zero.',
    calculatedAtLabel: 'Calculated at',
    participatingStudentsLabel: 'Participating students',
    completedInteractionsLabel: 'Completed interactions',
    activityStatsTitle: 'Independent activity statistics',
    activityStatsDescription:
      'Each speaking activity reports its own eligible records without a combined academic score.',
    scoreDefinitionsLabel: 'Comparable score definitions',
    syntheticSeriesLabel: 'Synthetic series',
    noComparableScoresLabel: 'No comparable score definitions available',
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
      conversation: 'Conversation',
      activity: 'Catch the Point',
      vocabFocus: 'Language Boost',
      nonScored: 'Not scored',
      lastActivity: 'Last attempt',
      outcome: 'Independent outcome',
      action: 'Action',
    },
    emptyTitle: 'No pilot activity recorded',
    emptyDescription:
      'Participant summaries, unit counts, and recent attempts will appear here once pilot sessions are recorded.',
    loadingLabel: 'Loading lecturer dashboard...',
    errorTitle: 'Unable to load lecturer dashboard',
    errorDescription:
      'A problem occurred while preparing the lecturer dashboard view. Try loading again.',
    periodFilterTitle: 'Reporting period',
    periodFromLabel: 'From date (UTC)',
    periodToLabel: 'To date (UTC, inclusive)',
    periodNote:
      'Dates convert to UTC boundaries: the start is inclusive and the end date includes the full UTC day. Every period-dependent dashboard metric uses this period.',
    clearPeriodAction: 'Clear period',
    activePeriodLabel: 'Active reporting period',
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
    quickActionsLabel: 'Pintasan ruang kerja dosen',
    createUnitAction: 'Buat unit',
    manageLearningAction: 'Kelola unit',
    manageUsersAction: 'Kelola pengguna',
    viewResultsAction: 'Buka hasil',
    settingsAction: 'Pengaturan akun',
    overallTitle: 'Volume sesi pilot',
    overallDescription:
      'Jumlah sesi dan status hasil pada data tersimpan; sesi tanpa skor tetap dibedakan dari skor nol.',
    calculatedAtLabel: 'Dihitung pada',
    participatingStudentsLabel: 'Mahasiswa berpartisipasi',
    completedInteractionsLabel: 'Interaksi selesai',
    activityStatsTitle: 'Statistik per aktivitas (independen)',
    activityStatsDescription:
      'Setiap aktivitas berbicara menampilkan catatan yang memenuhi syarat tanpa skor gabungan.',
    scoreDefinitionsLabel: 'Definisi skor yang sebanding',
    syntheticSeriesLabel: 'Seri sintetis',
    noComparableScoresLabel: 'Belum ada definisi skor yang sebanding',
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
      conversation: 'Conversation',
      activity: 'Catch the Point',
      vocabFocus: 'Language Boost',
      nonScored: 'Tanpa skor',
      lastActivity: 'Percobaan terakhir',
      outcome: 'Hasil independen',
      action: 'Tindakan',
    },
    emptyTitle: 'Belum ada aktivitas pilot',
    emptyDescription:
      'Ringkasan peserta, statistik unit, dan percobaan terbaru akan tampil di sini setelah sesi pilot tercatat.',
    loadingLabel: 'Memuat dasbor dosen...',
    errorTitle: 'Gagal memuat dasbor dosen',
    errorDescription:
      'Terjadi kendala saat menyiapkan tampilan dasbor dosen. Silakan coba lagi.',
    periodFilterTitle: 'Periode laporan',
    periodFromLabel: 'Dari tanggal (UTC)',
    periodToLabel: 'Sampai tanggal (UTC, inklusif)',
    periodNote:
      'Tanggal dikonversi ke batas UTC: awal inklusif dan tanggal akhir mencakup satu hari UTC penuh. Semua metrik dasbor yang bergantung periode memakai periode ini.',
    clearPeriodAction: 'Hapus periode',
    activePeriodLabel: 'Periode laporan aktif',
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
): LecturerDashboardCopy {
  return {
    common: getDashboardCommonCopy(locale),
    lecturer: LECTURER_COPY[locale],
  };
}
