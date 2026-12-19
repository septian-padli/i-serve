import type { UiLocale } from '@/lib/ui/types';
import {
  getDashboardCommonCopy,
  type DashboardCommonCopy,
} from './dashboard-copy';
import type {
  ActivityType,
  BannerImageMetadata,
  StudentBannerSlide,
} from './types';

export interface StudentDashboardCopy {
  common: DashboardCommonCopy;
  student: {
    pageTitle: string;
    welcomePrefix: string;
    welcomeSubtitle: string;
    browseLearningAction: string;
    practiceSummaryTitle: string;
    practiceSummaryDescription: string;
    overallTitle: string;
    overallDescription: string;
    activityStatsTitle: string;
    activityStatsDescription: string;
    continueTitle: string;
    continueDescription: string;
    nextFocusLabel: string;
    otherUnitsTitle: string;
    studioModesTitle: string;
    studioModesDescription: string;
    activityShortHints: Record<ActivityType, string>;
    freeSelectionNote: string;
    openUnitAction: string;
    continueUnitAction: string;
    reviewUnitAction: string;
    syntheticBadgeLabel: string;
    unitCompletedLabel: string;
    unitInProgressLabel: string;
    noPublishedUnits: string;
    noPublishedScenariosInUnit: string;
    publishedScenariosCount: (count: number) => string;
    objectivesCount: (count: number) => string;
    recentTitle: string;
    recentDescription: string;
    recentLimitedNotice: (shown: number, total: number) => string;
    recentMoreHistoryPrompt: (remaining: number) => string;
    viewHistoryAction: string;
    viewDetailAction: string;
    scoreLabel: string;
    progressTitle: string;
    progressDescription: string;
    progressMethodNote: string;
    progressSummary: (completed: number, total: number) => string;
    progressNoActivities: string;
    progressUnavailable: string;
    progressPartialDescription: string;
    unitProgressSummary: (completed: number, total: number) => string;
    learningErrorTitle: string;
    learningErrorDescription: string;
    historyErrorTitle: string;
    historyErrorDescription: string;
    statisticsErrorTitle: string;
    statisticsErrorDescription: string;
    bannerRegionLabel: string;
    bannerPrevAction: string;
    bannerNextAction: string;
    bannerSlideLabel: (index: number, total: number) => string;
    bannerPlaceholderImageLabel: string;
    bannerSlides: readonly StudentBannerSlide[];
    emptyRecentTitle: string;
    emptyRecentDescription: string;
    emptyTitle: string;
    emptyDescription: string;
    loadingLabel: string;
    errorTitle: string;
    errorDescription: string;
  };
}

/**
 * Banner artwork is locale-independent, so its path and intrinsic size live
 * here once and each locale only supplies its own alternative text.
 */
const BANNER_MEDIA = {
  catalog: {
    src: '/assets/images/banner/banner-01.webp',
    width: 1360,
    height: 765,
  },
  conversation: {
    src: '/assets/images/banner/banner-02.webp',
    width: 1360,
    height: 765,
  },
  vocab: {
    src: '/assets/images/banner/banner-03.webp',
    width: 1360,
    height: 765,
  },
} as const satisfies Record<string, Omit<BannerImageMetadata, 'alt'>>;

const STUDENT_COPY: Record<UiLocale, StudentDashboardCopy['student']> = {
  en: {
    pageTitle: 'Student Home',
    welcomePrefix: 'Welcome,',
    welcomeSubtitle:
      'Beyond the Menu speaking practice workspace. Pick any available unit and track each activity separately.',
    browseLearningAction: 'Learning',
    practiceSummaryTitle: 'Practice summary',
    practiceSummaryDescription:
      'Combined session counts alongside independent statistics for each activity.',
    overallTitle: 'Overall session summary',
    overallDescription:
      'Counts across your practice attempts. Non-scored outcomes stay separate from numeric zero.',
    activityStatsTitle: 'Activity statistics',
    activityStatsDescription:
      'Each activity tracks its own eligible attempts and independent status.',
    continueTitle: 'Continue learning',
    continueDescription:
      'Choose any available unit to practice at your own pace, in any order.',
    nextFocusLabel: 'Up next',
    otherUnitsTitle: 'Other available units',
    studioModesTitle: 'Three practice paths',
    studioModesDescription:
      'Each mode builds a distinct speaking skill and records its results separately.',
    activityShortHints: {
      conversation: 'Guided hospitality dialogue practice',
      activity: 'Five focused speaking questions',
      vocab_focus: 'Reference pronunciation & retry',
    },
    freeSelectionNote:
      'Units and available activities can be opened in any order without prerequisites.',
    openUnitAction: 'Open unit',
    continueUnitAction: 'Continue',
    reviewUnitAction: 'Review unit',
    syntheticBadgeLabel: 'Synthetic',
    unitCompletedLabel: 'Completed',
    unitInProgressLabel: 'In progress',
    noPublishedUnits: 'No units are available right now.',
    noPublishedScenariosInUnit: 'No scenarios available yet',
    publishedScenariosCount: (count) =>
      `${count} ${count === 1 ? 'scenario' : 'scenarios'}`,
    objectivesCount: (count) =>
      `${count} ${count === 1 ? 'objective' : 'objectives'}`,
    recentTitle: 'Recent practice attempts',
    recentDescription:
      'Latest attempts with independent interaction, assessment, and score states.',
    recentLimitedNotice: (shown, total) =>
      `Showing the latest ${shown} of ${total} practice attempts. Open your full history to view every session.`,
    recentMoreHistoryPrompt: (remaining) =>
      remaining === 1
        ? '1 earlier practice attempt is available on the history page.'
        : `${remaining} earlier practice attempts are available on the history page.`,
    viewHistoryAction: 'View full history',
    viewDetailAction: 'View result',
    scoreLabel: 'Score',
    progressTitle: 'Learning progress',
    progressDescription:
      'Your completed activities across all available units.',
    progressMethodNote: 'Interaction completion counts before assessment.',
    progressSummary: (completed, total) =>
      `${completed} of ${total} available ${total === 1 ? 'activity' : 'activities'} completed`,
    progressNoActivities: 'No available activities yet',
    progressUnavailable: 'Progress unavailable',
    progressPartialDescription:
      'Progress is withheld because learning content or history could not be loaded completely.',
    unitProgressSummary: (completed, total) =>
      `${completed} / ${total} activities completed`,
    learningErrorTitle: 'Unable to load learning units',
    learningErrorDescription:
      'Published learning content could not be loaded. Try again.',
    historyErrorTitle: 'Unable to load practice history',
    historyErrorDescription:
      'Your practice history could not be loaded completely. Progress is withheld until retry succeeds.',
    statisticsErrorTitle: 'Activity statistics unavailable',
    statisticsErrorDescription:
      'Persisted statistics could not be loaded. Learning content and history remain available.',
    bannerRegionLabel: 'Featured learning banners',
    bannerPrevAction: 'Previous banner',
    bannerNextAction: 'Next banner',
    bannerSlideLabel: (index, total) => `Go to banner ${index} of ${total}`,
    bannerPlaceholderImageLabel: '4:1 image slot (1200 × 300 px)',
    bannerSlides: [
      {
        id: 'banner-catalog',
        tone: 'conversation',
        badgeLabel: 'Featured',
        title: 'Practice speaking Beyond the Menu',
        description:
          'Open any published unit and move through Meet the Guest, Catch the Point, and Language Boost at your own pace.',
        action: {
          kind: 'route',
          label: 'Open learning catalog',
          route: '/app/learning',
        },
        image: { ...BANNER_MEDIA.catalog, alt: '' },
      },
      {
        id: 'banner-conversation',
        tone: 'ai-activity',
        badgeLabel: 'AI practice',
        title: 'Conversation and five-question activities',
        description:
          'Every activity is assessed on its own, so you can see exactly where your speaking improves.',
        image: { ...BANNER_MEDIA.conversation, alt: '' },
      },
      {
        id: 'banner-vocab',
        tone: 'vocab-focus',
        badgeLabel: 'Vocabulary',
        title: 'Language Boost with reference pronunciation',
        description:
          'Listen to the reference text, repeat it, and retry until your pronunciation matches.',
        image: { ...BANNER_MEDIA.vocab, alt: '' },
      },
    ],
    emptyRecentTitle: 'No attempts recorded yet',
    emptyRecentDescription:
      'Open a published unit to start Meet the Guest, Catch the Point, or Language Boost.',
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
      'Ruang latihan berbicara Beyond the Menu. Pilih unit secara bebas dan pantau hasil tiap aktivitas secara terpisah.',
    browseLearningAction: 'Pembelajaran',
    practiceSummaryTitle: 'Ringkasan latihan',
    practiceSummaryDescription:
      'Ringkasan percobaan Anda berdampingan dengan statistik terpisah tiap aktivitas.',
    overallTitle: 'Ringkasan sesi keseluruhan',
    overallDescription:
      'Jumlah seluruh percobaan latihan Anda. Status tanpa skor tetap dipisahkan dari nilai nol.',
    activityStatsTitle: 'Statistik per aktivitas',
    activityStatsDescription:
      'Setiap aktivitas mencatat percobaan yang memenuhi syarat dan statusnya secara independen.',
    continueTitle: 'Lanjutkan belajar',
    continueDescription:
      'Pilih unit yang tersedia untuk berlatih sesuai ritme Anda, dalam urutan apa pun.',
    nextFocusLabel: 'Fokus berikutnya',
    otherUnitsTitle: 'Unit lainnya',
    studioModesTitle: 'Tiga jalur latihan',
    studioModesDescription:
      'Setiap mode melatih keterampilan berbicara yang berbeda dan mencatat hasilnya secara terpisah.',
    activityShortHints: {
      conversation: 'Simulasi percakapan perhotelan',
      activity: 'Lima pertanyaan fokus berbicara',
      vocab_focus: 'Latihan pelafalan teks acuan',
    },
    freeSelectionNote:
      'Unit dan aktivitas yang tersedia dapat dibuka dalam urutan apa pun tanpa prasyarat.',
    openUnitAction: 'Buka unit',
    continueUnitAction: 'Lanjutkan',
    reviewUnitAction: 'Tinjau unit',
    syntheticBadgeLabel: 'Sintetis',
    unitCompletedLabel: 'Selesai',
    unitInProgressLabel: 'Sedang berjalan',
    noPublishedUnits: 'Belum ada unit yang tersedia saat ini.',
    noPublishedScenariosInUnit: 'Belum ada skenario tersedia',
    publishedScenariosCount: (count) => `${count} skenario`,
    objectivesCount: (count) => `${count} tujuan`,
    recentTitle: 'Percobaan latihan terbaru',
    recentDescription:
      'Percobaan terbaru beserta status interaksi, penilaian, dan skor yang terpisah.',
    recentLimitedNotice: (shown, total) =>
      `Menampilkan ${shown} percobaan terbaru dari ${total} percobaan. Buka riwayat lengkap untuk melihat semua sesi.`,
    recentMoreHistoryPrompt: (remaining) =>
      `${remaining} percobaan latihan lainnya tersedia di halaman riwayat.`,
    viewHistoryAction: 'Lihat seluruh riwayat',
    viewDetailAction: 'Lihat hasil',
    scoreLabel: 'Skor',
    progressTitle: 'Progres pembelajaran',
    progressDescription:
      'Ringkasan aktivitas yang sudah Anda selesaikan dari unit yang tersedia.',
    progressMethodNote: 'Penyelesaian interaksi dihitung sebelum penilaian.',
    progressSummary: (completed, total) =>
      `${completed} dari ${total} aktivitas tersedia selesai`,
    progressNoActivities: 'Belum ada aktivitas tersedia',
    progressUnavailable: 'Progres tidak tersedia',
    progressPartialDescription:
      'Progres tidak ditampilkan karena konten pembelajaran atau riwayat belum termuat lengkap.',
    unitProgressSummary: (completed, total) =>
      `${completed} / ${total} aktivitas selesai`,
    learningErrorTitle: 'Gagal memuat unit pembelajaran',
    learningErrorDescription:
      'Konten pembelajaran terbit tidak dapat dimuat. Coba lagi.',
    historyErrorTitle: 'Gagal memuat riwayat latihan',
    historyErrorDescription:
      'Riwayat latihan Anda tidak termuat lengkap. Progres tidak ditampilkan sampai percobaan ulang berhasil.',
    statisticsErrorTitle: 'Statistik aktivitas tidak tersedia',
    statisticsErrorDescription:
      'Statistik tersimpan tidak dapat dimuat. Konten pembelajaran dan riwayat tetap tersedia.',
    bannerRegionLabel: 'Banner sorotan pembelajaran',
    bannerPrevAction: 'Banner sebelumnya',
    bannerNextAction: 'Banner berikutnya',
    bannerSlideLabel: (index, total) => `Buka banner ${index} dari ${total}`,
    bannerPlaceholderImageLabel: 'Slot gambar 4:1 (1200 × 300 px)',
    bannerSlides: [
      {
        id: 'banner-catalog',
        tone: 'conversation',
        badgeLabel: 'Sorotan',
        title: 'Latihan berbicara Beyond the Menu',
        description:
          'Buka unit terbit mana pun dan jalani Meet the Guest, Catch the Point, serta Language Boost sesuai ritme Anda.',
        action: {
          kind: 'route',
          label: 'Buka katalog pembelajaran',
          route: '/app/learning',
        },
        image: { ...BANNER_MEDIA.catalog, alt: '' },
      },
      {
        id: 'banner-conversation',
        tone: 'ai-activity',
        badgeLabel: 'Latihan AI',
        title: 'Percakapan dan aktivitas lima soal',
        description:
          'Setiap aktivitas dinilai secara terpisah, sehingga Anda tahu persis bagian bicara yang meningkat.',
        image: { ...BANNER_MEDIA.conversation, alt: '' },
      },
      {
        id: 'banner-vocab',
        tone: 'vocab-focus',
        badgeLabel: 'Kosakata',
        title: 'Language Boost dengan pelafalan acuan',
        description:
          'Dengarkan teks acuan, ulangi, dan coba lagi sampai pelafalan Anda sesuai.',
        image: { ...BANNER_MEDIA.vocab, alt: '' },
      },
    ],
    emptyRecentTitle: 'Belum ada percobaan tercatat',
    emptyRecentDescription:
      'Buka unit terbit untuk menjalankan percakapan, aktivitas lima soal, atau latihan kosakata.',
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
