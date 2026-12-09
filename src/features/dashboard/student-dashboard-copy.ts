import type { UiLocale } from '@/lib/ui/types';
import {
  getDashboardCommonCopy,
  type DashboardCommonCopy,
} from './dashboard-copy';

export interface StudentDashboardCopy {
  common: DashboardCommonCopy;
  student: {
    pageTitle: string;
    welcomePrefix: string;
    welcomeSubtitle: string;
    browseLearningAction: string;
    openSettingsAction: string;
    overallTitle: string;
    overallDescription: string;
    activityStatsTitle: string;
    activityStatsDescription: string;
    continueTitle: string;
    continueDescription: string;
    freeSelectionNote: string;
    openUnitAction: string;
    noPublishedUnits: string;
    noPublishedScenariosInUnit: string;
    publishedScenariosCount: (count: number) => string;
    objectivesCount: (count: number) => string;
    recentTitle: string;
    recentDescription: string;
    viewHistoryAction: string;
    viewDetailAction: string;
    emptyRecentTitle: string;
    emptyRecentDescription: string;
    emptyTitle: string;
    emptyDescription: string;
    loadingLabel: string;
    errorTitle: string;
    errorDescription: string;
  };
}

const STUDENT_COPY: Record<UiLocale, StudentDashboardCopy['student']> = {
  en: {
    pageTitle: 'Student Home',
    welcomePrefix: 'Welcome,',
    welcomeSubtitle:
      'Beyond the Menu speaking practice workspace. Choose any published unit freely and track each activity separately.',
    browseLearningAction: 'Open learning catalog',
    openSettingsAction: 'Account settings',
    overallTitle: 'Overall session summary',
    overallDescription:
      'Counts across your synthetic practice attempts. Non-scored outcomes stay separate from numeric zero.',
    activityStatsTitle: 'Activity statistics',
    activityStatsDescription:
      'Each activity tracks its own eligible attempts and independent status.',
    continueTitle: 'Continue learning',
    continueDescription:
      'Published Beyond the Menu units ready for practice in this prototype.',
    freeSelectionNote:
      'Units and available activities can be opened in any order without prerequisites.',
    openUnitAction: 'Open unit',
    noPublishedUnits: 'No units are published right now.',
    noPublishedScenariosInUnit: 'No published scenarios available yet',
    publishedScenariosCount: (count) =>
      `${count} published ${count === 1 ? 'scenario' : 'scenarios'}`,
    objectivesCount: (count) =>
      `${count} ${count === 1 ? 'objective' : 'objectives'}`,
    recentTitle: 'Recent practice attempts',
    recentDescription:
      'Latest synthetic attempts with independent interaction, assessment, and score states.',
    viewHistoryAction: 'View full history',
    viewDetailAction: 'View result',
    emptyRecentTitle: 'No attempts recorded yet',
    emptyRecentDescription:
      'Open a published unit to run a simulated conversation, five-question activity, or vocab focus session.',
    emptyTitle: 'No practice activity yet',
    emptyDescription:
      'Your learning summary and recent attempts will appear here once units are published and you complete a practice session.',
    loadingLabel: 'Loading student dashboard...',
    errorTitle: 'Unable to load student dashboard',
    errorDescription:
      'A problem occurred while preparing the dashboard view. Try loading again.',
  },
  id: {
    pageTitle: 'Beranda Mahasiswa',
    welcomePrefix: 'Selamat datang,',
    welcomeSubtitle:
      'Ruang latihan berbicara Beyond the Menu. Pilih unit terbit secara bebas dan pantau hasil tiap aktivitas secara terpisah.',
    browseLearningAction: 'Buka katalog pembelajaran',
    openSettingsAction: 'Pengaturan akun',
    overallTitle: 'Ringkasan sesi keseluruhan',
    overallDescription:
      'Jumlah seluruh percobaan latihan sintetis Anda. Status tanpa skor tetap dipisahkan dari nilai nol.',
    activityStatsTitle: 'Statistik per aktivitas',
    activityStatsDescription:
      'Setiap aktivitas mencatat percobaan yang memenuhi syarat dan statusnya secara independen.',
    continueTitle: 'Lanjutkan belajar',
    continueDescription:
      'Unit Beyond the Menu terbit yang siap diakses pada prototipe ini.',
    freeSelectionNote:
      'Unit dan aktivitas yang tersedia dapat dibuka dalam urutan apa pun tanpa prasyarat.',
    openUnitAction: 'Buka unit',
    noPublishedUnits: 'Belum ada unit yang diterbitkan saat ini.',
    noPublishedScenariosInUnit: 'Belum ada skenario terbit',
    publishedScenariosCount: (count) => `${count} skenario terbit`,
    objectivesCount: (count) => `${count} tujuan`,
    recentTitle: 'Percobaan latihan terbaru',
    recentDescription:
      'Percobaan sintetis terbaru beserta status interaksi, penilaian, dan skor yang terpisah.',
    viewHistoryAction: 'Lihat seluruh riwayat',
    viewDetailAction: 'Lihat hasil',
    emptyRecentTitle: 'Belum ada percobaan tercatat',
    emptyRecentDescription:
      'Buka unit terbit untuk menjalankan simulasi percakapan, aktivitas lima soal, atau latihan kosakata.',
    emptyTitle: 'Belum ada aktivitas latihan',
    emptyDescription:
      'Ringkasan belajar dan percobaan terbaru Anda akan tampil di sini setelah unit diterbitkan dan Anda menyelesaikan sesi latihan.',
    loadingLabel: 'Memuat beranda mahasiswa...',
    errorTitle: 'Gagal memuat beranda mahasiswa',
    errorDescription:
      'Terjadi kendala saat menyiapkan tampilan beranda. Silakan coba lagi.',
  },
};

export function getStudentDashboardCopy(
  locale: UiLocale,
): StudentDashboardCopy {
  return {
    common: getDashboardCommonCopy(locale),
    student: STUDENT_COPY[locale],
  };
}
