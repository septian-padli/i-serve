import type { UiLocale } from '@/lib/ui/types';
import type { ActivityType, SessionSummary } from './types';

export interface DashboardCopy {
  common: {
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
  };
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

const DASHBOARD_COPY: Record<UiLocale, DashboardCopy> = {
  en: {
    common: {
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
    student: {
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
    lecturer: {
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
  },
  id: {
    common: {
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
    student: {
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
    lecturer: {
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
  },
};

export function getDashboardCopy(locale: UiLocale): DashboardCopy {
  return DASHBOARD_COPY[locale];
}
