import type { UiLocale } from '@/lib/ui/types';
import type { ActivityType, SessionSummary } from './types';

export interface DashboardCommonCopy {
  sampleBadge: string;
  sampleBannerTitle: string;
  sampleBannerBody: string;
  unavailableLabel: string;
  noScoreRecorded: string;
  scoreScaleLabel: string;
  averageSampleLabel: string;
  eligibleCountLabel: string;
  syntheticSeriesLabel: string;
  totalSessionsLabel: string;
  scoredSessionsLabel: string;
  nonScoredSessionsLabel: string;
  pendingSessionsLabel: string;
  withheldSessionsLabel: string;
  failedOrCancelledLabel: string;
  noCombinedScoreNote: string;
  statisticsStatusLabels: {
    ready: string;
    pending: string;
    stale: string;
    unavailable: string;
  };
  activityLabels: Record<ActivityType, string>;
  interactionStatusLabels: Record<
    SessionSummary['status']['interactionStatus'],
    string
  >;
  assessmentStatusLabels: Record<
    NonNullable<SessionSummary['status']['assessmentStatus']>,
    string
  >;
}

const COMMON_COPY: Record<UiLocale, DashboardCommonCopy> = {
  en: {
    sampleBadge: 'Active',
    sampleBannerTitle: 'Session data',
    sampleBannerBody:
      'Units, session counts, and recent activity rows reflect the current workspace data.',
    unavailableLabel: 'Unavailable',
    noScoreRecorded: 'No score recorded',
    scoreScaleLabel: 'Scale',
    averageSampleLabel: 'Mean',
    eligibleCountLabel: 'Scored records',
    syntheticSeriesLabel: 'Synthetic series',
    totalSessionsLabel: 'Total sessions',
    scoredSessionsLabel: 'Scored sessions',
    nonScoredSessionsLabel: 'Without final score',
    pendingSessionsLabel: 'Pending / processing',
    withheldSessionsLabel: 'Withheld (NE)',
    failedOrCancelledLabel: 'Failed / cancelled',
    noCombinedScoreNote:
      'Meet the Guest, Catch the Point, and Language Boost remain independent; no combined academic score is calculated.',
    statisticsStatusLabels: {
      ready: 'Ready',
      pending: 'Pending calculation',
      stale: 'Refresh needed',
      unavailable: 'Unavailable',
    },
    activityLabels: {
      conversation: 'Meet the Guest',
      activity: 'Catch the Point',
      vocab_focus: 'Language Boost',
    },
    interactionStatusLabels: {
      created: 'Created',
      active: 'Active',
      interrupted: 'Interrupted',
      finished: 'Finished',
      failed: 'Failed',
      cancelled: 'Cancelled',
    },
    assessmentStatusLabels: {
      pending: 'Assessment pending',
      processing: 'Assessing',
      completed: 'Assessed',
      withheld: 'Withheld (NE)',
      failed: 'Assessment failed',
      not_applicable: 'Not scored',
    },
  },
  id: {
    sampleBadge: 'Aktif',
    sampleBannerTitle: 'Data sesi',
    sampleBannerBody:
      'Unit, jumlah sesi, dan daftar aktivitas mencerminkan data ruang kerja saat ini.',
    unavailableLabel: 'Tidak tersedia',
    noScoreRecorded: 'Belum ada skor',
    scoreScaleLabel: 'Skala',
    averageSampleLabel: 'Rata-rata',
    eligibleCountLabel: 'Sesi ternilai',
    syntheticSeriesLabel: 'Seri sintetis',
    totalSessionsLabel: 'Total sesi',
    scoredSessionsLabel: 'Sesi berskor',
    nonScoredSessionsLabel: 'Tanpa skor akhir',
    pendingSessionsLabel: 'Menunggu / diproses',
    withheldSessionsLabel: 'Ditahan (NE)',
    failedOrCancelledLabel: 'Gagal / dibatalkan',
    noCombinedScoreNote:
      'Meet the Guest, Catch the Point, dan Language Boost tetap terpisah; tidak ada skor akademik gabungan yang dihitung.',
    statisticsStatusLabels: {
      ready: 'Siap',
      pending: 'Menunggu perhitungan',
      stale: 'Perlu pembaruan',
      unavailable: 'Tidak tersedia',
    },
    activityLabels: {
      conversation: 'Meet the Guest',
      activity: 'Catch the Point',
      vocab_focus: 'Language Boost',
    },
    interactionStatusLabels: {
      created: 'Dibuat',
      active: 'Aktif',
      interrupted: 'Terputus',
      finished: 'Selesai',
      failed: 'Gagal',
      cancelled: 'Dibatalkan',
    },
    assessmentStatusLabels: {
      pending: 'Menunggu penilaian',
      processing: 'Sedang dinilai',
      completed: 'Ternilai',
      withheld: 'Ditahan (NE)',
      failed: 'Penilaian gagal',
      not_applicable: 'Tidak dinilai',
    },
  },
};

export function getDashboardCommonCopy(locale: UiLocale): DashboardCommonCopy {
  return COMMON_COPY[locale];
}
