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
    sampleBadge: 'Sample fixture',
    sampleBannerTitle: 'Synthetic preview data (not persisted)',
    sampleBannerBody:
      'The units, session counts, and recent activity rows shown below are labeled synthetic fixtures for layout preview only. They are not saved in the database, represent no real learners, and do not define academic rubric weights, pass thresholds, or a combined overall score.',
    unavailableLabel: 'Unavailable in foundation',
    noScoreRecorded: 'No score recorded',
    scoreScaleLabel: 'Sample scale',
    averageSampleLabel: 'Sample mean',
    eligibleCountLabel: 'Scored records',
    totalSessionsLabel: 'Total sessions',
    scoredSessionsLabel: 'Scored sessions',
    nonScoredSessionsLabel: 'Without final score',
    pendingSessionsLabel: 'Pending / processing',
    withheldSessionsLabel: 'Withheld (NE)',
    failedOrCancelledLabel: 'Failed / cancelled',
    noCombinedScoreNote:
      'Conversation, AI Activity, and Vocab Focus remain independent; no combined academic score is calculated.',
    statisticsStatusLabels: {
      ready: 'Preview ready',
      pending: 'Pending calculation',
      stale: 'Refresh needed',
      unavailable: 'Unavailable',
    },
    activityLabels: {
      conversation: 'AI Conversation',
      activity: 'AI Activity',
      vocab_focus: 'Vocab Focus',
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
    sampleBadge: 'Data contoh',
    sampleBannerTitle: 'Data pratinjau sintetis (tidak disimpan)',
    sampleBannerBody:
      'Unit, jumlah sesi, dan daftar aktivitas di bawah ini adalah data contoh sintetis untuk pratinjau tata letak saja. Data ini tidak disimpan ke basis data, bukan data peserta nyata, dan tidak menetapkan bobot rubrik, ambang kelulusan, atau skor gabungan.',
    unavailableLabel: 'Belum tersedia pada fondasi',
    noScoreRecorded: 'Belum ada skor',
    scoreScaleLabel: 'Skala contoh',
    averageSampleLabel: 'Rata-rata contoh',
    eligibleCountLabel: 'Sesi ternilai',
    totalSessionsLabel: 'Total sesi',
    scoredSessionsLabel: 'Sesi berskor',
    nonScoredSessionsLabel: 'Tanpa skor akhir',
    pendingSessionsLabel: 'Menunggu / diproses',
    withheldSessionsLabel: 'Ditahan (NE)',
    failedOrCancelledLabel: 'Gagal / dibatalkan',
    noCombinedScoreNote:
      'Conversation, AI Activity, dan Vocab Focus tetap terpisah; tidak ada skor akademik gabungan yang dihitung.',
    statisticsStatusLabels: {
      ready: 'Pratinjau siap',
      pending: 'Menunggu perhitungan',
      stale: 'Perlu pembaruan',
      unavailable: 'Tidak tersedia',
    },
    activityLabels: {
      conversation: 'AI Conversation',
      activity: 'AI Activity',
      vocab_focus: 'Vocab Focus',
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
