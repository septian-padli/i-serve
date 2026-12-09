import type { UiLocale } from '@/lib/ui/types';

export interface LandingActivitySummary {
  id: 'conversation' | 'activity' | 'vocab_focus';
  title: string;
  tag: string;
  description: string;
  assessmentTiming: string;
}

export interface LandingRoleSummary {
  role: 'student' | 'lecturer';
  title: string;
  description: string;
  capabilities: readonly string[];
  ctaLabel: string;
}

export interface LandingCopy {
  hero: {
    moduleLabel: string;
    title: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    bilingualNote: string;
    foundationBadge: string;
    foundationNote: string;
  };
  structureCard: {
    title: string;
    subtitle: string;
    hierarchyLabel: string;
    hierarchySteps: readonly string[];
    independenceNote: string;
  };
  activitiesSection: {
    title: string;
    description: string;
    items: readonly LandingActivitySummary[];
  };
  rolesSection: {
    title: string;
    description: string;
    items: readonly LandingRoleSummary[];
  };
  scopeSection: {
    title: string;
    body: string;
    privacyNote: string;
    privacyLabel: string;
  };
}

const LANDING_COPY: Record<UiLocale, LandingCopy> = {
  en: {
    hero: {
      moduleLabel: 'Beyond the Menu · English for Hospitality',
      title: 'Speaking practice for restaurant and food service English',
      lead: 'A bilingual web application being built for doctoral research on English for Hospitality. This foundation provides account access and sample dashboards. The speaking activities described below are planned and are not available yet.',
      primaryCta: 'Register as Student',
      secondaryCta: 'Sign in',
      bilingualNote:
        'Interface controls support English and Indonesian. All learning exercises stay in English.',
      foundationBadge: 'Foundation build',
      foundationNote:
        'Account access and role dashboards are live. Voice practice is planned and not connected.',
    },
    structureCard: {
      title: 'How learning content is organized',
      subtitle: 'Flexible unit selection with independent activity tracking',
      hierarchyLabel: 'Content structure',
      hierarchySteps: [
        'Published Unit (e.g. Telephone Courtesy, Menu Talk)',
        'Restaurant & F&B Service Scenario',
        'Optional Practice: Conversation, AI Activity, or Vocab Focus',
      ],
      independenceNote:
        'Each activity produces its own assessment record and feedback without forcing a fixed completion order.',
    },
    activitiesSection: {
      title: 'Three independent speaking activities',
      description:
        'Lecturers configure which activities are available per scenario. Results are recorded separately for each mode.',
      items: [
        {
          id: 'conversation',
          title: 'AI Conversation',
          tag: 'Role-play',
          description:
            'Interactive voice role-play with a Virtual Guest grounded in approved restaurant context, guest details, and scenario objectives.',
          assessmentTiming: 'Assessed after session completion.',
        },
        {
          id: 'activity',
          title: 'AI Activity',
          tag: '5 spoken questions',
          description:
            'Audio questions selected uniquely from the scenario question bank, paired with spoken answers recorded in sequence.',
          assessmentTiming:
            'Assessed only after all five answers are submitted.',
        },
        {
          id: 'vocab_focus',
          title: 'Vocab Focus',
          tag: 'Pronunciation',
          description:
            'Focused pronunciation practice against hospitality words, phrases, and service sentences from the scenario pool.',
          assessmentTiming:
            'Evaluates item readings and records a separate session score.',
        },
      ],
    },
    rolesSection: {
      title: 'Built for Students and Lecturers',
      description:
        'Access is separated by server-verified account roles. Public registration creates Student accounts only.',
      items: [
        {
          role: 'student',
          title: 'Students',
          description:
            'Self-register for an active Student account, choose available units freely, and review personal feedback.',
          capabilities: [
            'Browse published units and scenarios in any order',
            'Complete voice practice using browser microphone controls',
            'Review independent scores, feedback, and attempt history',
          ],
          ctaLabel: 'Create Student account',
        },
        {
          role: 'lecturer',
          title: 'Lecturers',
          description:
            'Manage units, scenarios, and activity availability, and monitor research outcomes across participants.',
          capabilities: [
            'Author and publish units, materials, and scenario configurations',
            'Monitor student attempts across Conversation, Activity, and Vocab Focus',
            'Review structured learning results for research analysis',
          ],
          ctaLabel: 'Lecturer sign in',
        },
      ],
    },
    scopeSection: {
      title: 'Research scope and audio handling',
      body: 'This application is a focused speaking-practice medium for the Beyond the Menu module rather than a general-purpose chatbot, full textbook, or restaurant booking system.',
      privacyNote:
        'Student voice recordings are handled temporarily for activity processing and assessment, and are not permanently archived as student audio logs.',
      privacyLabel: 'Audio privacy',
    },
  },
  id: {
    hero: {
      moduleLabel: 'Beyond the Menu · English for Hospitality',
      title: 'Latihan berbicara bahasa Inggris untuk layanan restoran dan F&B',
      lead: 'Aplikasi web dwibahasa yang sedang dikembangkan untuk penelitian doktoral English for Hospitality. Fondasi ini menyediakan akses akun dan dasbor contoh. Aktivitas berbicara di bawah masih direncanakan dan belum tersedia.',
      primaryCta: 'Daftar sebagai Mahasiswa',
      secondaryCta: 'Masuk',
      bilingualNote:
        'Antarmuka tersedia dalam bahasa Inggris dan Indonesia. Seluruh latihan pembelajaran tetap berbahasa Inggris.',
      foundationBadge: 'Versi fondasi',
      foundationNote:
        'Akses akun dan dasbor peran sudah aktif. Latihan suara masih direncanakan dan belum terhubung.',
    },
    structureCard: {
      title: 'Struktur konten pembelajaran',
      subtitle: 'Pemilihan unit fleksibel dengan pencatatan aktivitas terpisah',
      hierarchyLabel: 'Hierarki konten',
      hierarchySteps: [
        'Unit Terbit (mis. Telephone Courtesy, Menu Talk)',
        'Skenario Layanan Restoran & F&B',
        'Aktivitas Opsional: Conversation, AI Activity, atau Vocab Focus',
      ],
      independenceNote:
        'Setiap aktivitas menghasilkan penilaian dan umpan balik tersendiri tanpa urutan kelulusan wajib.',
    },
    activitiesSection: {
      title: 'Tiga aktivitas berbicara yang berdiri sendiri',
      description:
        'Dosen mengatur aktivitas yang aktif pada tiap skenario. Hasil dinilai secara terpisah untuk masing-masing mode.',
      items: [
        {
          id: 'conversation',
          title: 'AI Conversation',
          tag: 'Simulasi peran',
          description:
            'Simulasi percakapan suara dengan Virtual Guest berdasarkan konteks restoran, peran tamu, dan tujuan skenario yang disetujui.',
          assessmentTiming: 'Dinilai setelah sesi percakapan selesai.',
        },
        {
          id: 'activity',
          title: 'AI Activity',
          tag: '5 pertanyaan lisan',
          description:
            'Pertanyaan audio unik dari bank soal skenario yang dijawab secara lisan secara berurutan.',
          assessmentTiming:
            'Dinilai setelah kelima jawaban selesai dikirimkan.',
        },
        {
          id: 'vocab_focus',
          title: 'Vocab Focus',
          tag: 'Pelafalan',
          description:
            'Latihan pelafalan kata, frasa, dan kalimat layanan perhotelan berdasarkan teks rujukan skenario.',
          assessmentTiming:
            'Menilai pelafalan tiap item dan mencatat skor sesi tersendiri.',
        },
      ],
    },
    rolesSection: {
      title: 'Dirancang untuk Mahasiswa dan Dosen',
      description:
        'Akses dipisahkan berdasarkan peran akun terverifikasi di server. Registrasi publik hanya membuat akun Mahasiswa.',
      items: [
        {
          role: 'student',
          title: 'Mahasiswa',
          description:
            'Daftar mandiri untuk mengaktifkan akun Mahasiswa, pilih unit terbit secara bebas, dan tinjau umpan balik pribadi.',
          capabilities: [
            'Memilih unit dan skenario terbit tanpa prasyarat berurutan',
            'Menjalankan latihan suara melalui kontrol mikrofon peramban',
            'Meninjau skor terpisah, umpan balik, dan riwayat latihan',
          ],
          ctaLabel: 'Buat akun Mahasiswa',
        },
        {
          role: 'lecturer',
          title: 'Dosen',
          description:
            'Mengelola unit, skenario, dan ketersediaan aktivitas serta memantau hasil pembelajaran peserta penelitian.',
          capabilities: [
            'Menyusun dan menerbitkan unit, materi, serta konfigurasi skenario',
            'Memantau percobaan Mahasiswa pada Conversation, Activity, dan Vocab Focus',
            'Meninjau hasil terstruktur untuk kebutuhan analisis penelitian',
          ],
          ctaLabel: 'Masuk sebagai Dosen',
        },
      ],
    },
    scopeSection: {
      title: 'Cakupan penelitian dan penanganan audio',
      body: 'Aplikasi ini berfungsi sebagai media latihan berbicara terfokus untuk modul Beyond the Menu, bukan chatbot serbaguna, buku teks penuh, atau sistem reservasi restoran.',
      privacyNote:
        'Rekaman suara Mahasiswa diproses sementara untuk kebutuhan aktivitas dan penilaian, dan tidak disimpan permanen sebagai arsip audio Mahasiswa.',
      privacyLabel: 'Privasi audio',
    },
  },
};

export function getLandingCopy(locale: UiLocale): LandingCopy {
  return LANDING_COPY[locale];
}
