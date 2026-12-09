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
    overallTitle: string;
    overallDescription: string;
    activityStatsTitle: string;
    activityStatsDescription: string;
    unitStatsTitle: string;
    unitStatsDescription: string;
    manageLearningAction: string;
    studentStatsTitle: string;
    studentStatsDescription: string;
    manageUsersAction: string;
    recentTitle: string;
    recentDescription: string;
    viewResultsAction: string;
    columns: {
      participant: string;
      unit: string;
      status: string;
      scenarios: string;
      conversation: string;
      activity: string;
      vocabFocus: string;
      nonScored: string;
      lastActivity: string;
      outcome: string;
    };
    emptyTitle: string;
    emptyDescription: string;
    loadingLabel: string;
    errorTitle: string;
    errorDescription: string;
  };
}

const LECTURER_COPY: Record<UiLocale, LecturerDashboardCopy['lecturer']> = {
  en: {
    pageTitle: 'Lecturer Dashboard',
    welcomePrefix: 'Signed in as',
    welcomeSubtitle:
      'Pilot monitoring overview for Beyond the Menu across participants, units, and independent speaking activities.',
    overallTitle: 'Overall pilot sessions',
    overallDescription:
      'Session volume and outcome states across synthetic pilot records, without combining activity scores.',
    activityStatsTitle: 'Activity statistics',
    activityStatsDescription:
      'Independent statistics per speaking activity; pending records are never converted to zero.',
    unitStatsTitle: 'Unit statistics',
    unitStatsDescription:
      'Sample Beyond the Menu unit readiness and session counts by activity.',
    manageLearningAction: 'Manage learning',
    studentStatsTitle: 'Student statistics',
    studentStatsDescription:
      'Sample participant activity counts using non-personal synthetic identifiers.',
    manageUsersAction: 'Manage users',
    recentTitle: 'Recent pilot activities',
    recentDescription:
      'Latest sample attempts across participants with distinct completion and assessment statuses.',
    viewResultsAction: 'Open results',
    columns: {
      participant: 'Participant (sample)',
      unit: 'Unit',
      status: 'Status',
      scenarios: 'Scenarios',
      conversation: 'Conversation',
      activity: 'AI Activity',
      vocabFocus: 'Vocab Focus',
      nonScored: 'Not scored',
      lastActivity: 'Last attempt',
      outcome: 'Independent outcome',
    },
    emptyTitle: 'No pilot activity recorded',
    emptyDescription:
      'Participant summaries, unit counts, and recent attempts will appear here once pilot sessions are recorded.',
    loadingLabel: 'Loading lecturer dashboard...',
    errorTitle: 'Unable to load lecturer dashboard',
    errorDescription:
      'A problem occurred while preparing the lecturer dashboard view. Try loading again.',
  },
  id: {
    pageTitle: 'Dasbor Dosen',
    welcomePrefix: 'Masuk sebagai',
    welcomeSubtitle:
      'Ringkasan pemantauan pilot Beyond the Menu per peserta, unit, dan masing-masing aktivitas berbicara.',
    overallTitle: 'Ringkasan sesi pilot',
    overallDescription:
      'Volume sesi dan status hasil pada data contoh pilot, tanpa menggabungkan skor antaraktivitas.',
    activityStatsTitle: 'Statistik per aktivitas',
    activityStatsDescription:
      'Statistik independen per aktivitas berbicara; status menunggu tidak pernah diubah menjadi nol.',
    unitStatsTitle: 'Statistik unit',
    unitStatsDescription:
      'Kesiapan contoh unit Beyond the Menu dan jumlah sesi tiap aktivitas.',
    manageLearningAction: 'Kelola pembelajaran',
    studentStatsTitle: 'Statistik mahasiswa',
    studentStatsDescription:
      'Ringkasan jumlah sesi contoh peserta menggunakan pengenal sintetis non-pribadi.',
    manageUsersAction: 'Kelola pengguna',
    recentTitle: 'Aktivitas pilot terbaru',
    recentDescription:
      'Percobaan contoh terbaru lintas peserta dengan status penyelesaian dan penilaian yang jelas.',
    viewResultsAction: 'Buka hasil',
    columns: {
      participant: 'Peserta (contoh)',
      unit: 'Unit',
      status: 'Status',
      scenarios: 'Skenario',
      conversation: 'Conversation',
      activity: 'AI Activity',
      vocabFocus: 'Vocab Focus',
      nonScored: 'Tanpa skor',
      lastActivity: 'Percobaan terakhir',
      outcome: 'Hasil independen',
    },
    emptyTitle: 'Belum ada aktivitas pilot',
    emptyDescription:
      'Ringkasan peserta, statistik unit, dan percobaan terbaru akan tampil di sini setelah sesi pilot tercatat.',
    loadingLabel: 'Memuat dasbor dosen...',
    errorTitle: 'Gagal memuat dasbor dosen',
    errorDescription:
      'Terjadi kendala saat menyiapkan tampilan dasbor dosen. Silakan coba lagi.',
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
