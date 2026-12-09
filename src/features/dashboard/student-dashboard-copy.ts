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
    overallTitle: string;
    overallDescription: string;
    activityStatsTitle: string;
    activityStatsDescription: string;
    continueTitle: string;
    continueDescription: string;
    openUnitAction: string;
    recentTitle: string;
    recentDescription: string;
    viewHistoryAction: string;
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
      'Beyond the Menu speaking practice overview. Choose published units freely when learning routes are enabled.',
    overallTitle: 'Overall session summary',
    overallDescription:
      'Counts across your practice attempts, keeping non-scored outcomes separate from zero.',
    activityStatsTitle: 'Activity statistics',
    activityStatsDescription:
      'Each activity tracks its own eligible attempts and independent score series.',
    continueTitle: 'Continue learning',
    continueDescription:
      'Sample Beyond the Menu units and scenarios showing which practice modes are configured.',
    openUnitAction: 'Open unit',
    recentTitle: 'Recent activities',
    recentDescription:
      'Latest sample practice attempts with independent interaction and assessment states.',
    viewHistoryAction: 'View full history',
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
      'Ringkasan latihan berbicara Beyond the Menu. Pilih unit terbit secara bebas saat rute pembelajaran sudah aktif.',
    overallTitle: 'Ringkasan sesi keseluruhan',
    overallDescription:
      'Jumlah seluruh percobaan latihan Anda, dengan status tanpa skor dipisahkan dari nilai nol.',
    activityStatsTitle: 'Statistik per aktivitas',
    activityStatsDescription:
      'Setiap aktivitas mencatat percobaan yang memenuhi syarat dan seri skor secara terpisah.',
    continueTitle: 'Lanjutkan belajar',
    continueDescription:
      'Contoh unit dan skenario Beyond the Menu yang menampilkan mode latihan yang tersedia.',
    openUnitAction: 'Buka unit',
    recentTitle: 'Aktivitas terbaru',
    recentDescription:
      'Percobaan latihan contoh terbaru beserta status interaksi dan penilaian yang terpisah.',
    viewHistoryAction: 'Lihat seluruh riwayat',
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
