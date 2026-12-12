import type { UiLocale } from '@/lib/ui/types';

export interface LandingCopy {
  nav: {
    skipToContent: string;
    primaryNavLabel: string;
    pageSectionsLabel: string;
    menuLabel: string;
    menuCloseLabel: string;
    menuTitle: string;
    dashboardCta: string;
    links: {
      activities: string;
      start: string;
    };
  };
  hero: {
    titleLead: string;
    titleAccent: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    bilingualNote: string;
    availabilityNote: string;
    serverLabel: string;
    serverLine: string;
  };
  activities: {
    eyebrow: string;
    title: string;
    description: string;
    items: readonly {
      id: 'conversation' | 'activity' | 'vocab_focus';
      name: string;
      tag: string;
      description: string;
    }[];
  };
  start: {
    eyebrow: string;
    title: string;
    description: string;
    steps: readonly { step: string; title: string; detail: string }[];
    primaryCta: string;
    secondaryCta: string;
    privacyNote: string;
  };
  footer: {
    tagline: string;
    links: readonly { href: string; label: string }[];
    rights: string;
    backToTop: string;
  };
}

const LANDING_COPY: Record<UiLocale, LandingCopy> = {
  en: {
    nav: {
      skipToContent: 'Skip to main content',
      primaryNavLabel: 'Primary navigation',
      pageSectionsLabel: 'Page sections',
      menuLabel: 'Open menu',
      menuCloseLabel: 'Close menu',
      menuTitle: 'Menu',
      dashboardCta: 'Go to dashboard',
      links: {
        activities: 'Activities',
        start: 'Get started',
      },
    },
    hero: {
      titleLead: 'Go beyond',
      titleAccent: 'the menu.',
      lead: 'i-serve is an English learning platform for hospitality students, designed for AI-assisted speaking practice. Practise the language of real service through contextual restaurant scenarios.',
      primaryCta: 'Register as Student',
      secondaryCta: 'Sign in',
      bilingualNote:
        'The interface is available in English and Indonesian. Speaking exercises stay in English.',
      availabilityNote:
        'Student and Lecturer accounts are live. Practice runs inside the app after sign-in; this page does not run live AI or score anything.',
      serverLabel: 'Inside a scenario',
      serverLine: 'English for the moment a guest asks a question.',
    },
    activities: {
      eyebrow: 'Learning activities',
      title: 'What will you practise?',
      description: 'Each scenario can offer three kinds of speaking practice.',
      items: [
        {
          id: 'conversation',
          name: 'AI Conversation',
          tag: 'Role-play',
          description: 'Role-play a service exchange with a virtual guest.',
        },
        {
          id: 'activity',
          name: 'AI Activity',
          tag: 'Listen & answer',
          description: 'Listen to spoken questions and answer them out loud.',
        },
        {
          id: 'vocab_focus',
          name: 'Vocab Focus',
          tag: 'Pronunciation',
          description:
            'Practise vocabulary and pronunciation against a reference text.',
        },
      ],
    },
    start: {
      eyebrow: 'Getting started',
      title: 'Start your learning journey.',
      description: 'Sign in, pick a unit and open a scenario to begin.',
      steps: [
        {
          step: '01',
          title: 'Create an account or sign in',
          detail: 'Public registration creates a Student account.',
        },
        {
          step: '02',
          title: 'Choose an available learning unit',
          detail: 'Open a published unit from the learning catalog.',
        },
        {
          step: '03',
          title: 'Select a scenario and start practising',
          detail: 'Pick an activity enabled for that scenario.',
        },
      ],
      primaryCta: 'Register as Student',
      secondaryCta: 'Sign in',
      privacyNote:
        'When voice practice is active, student audio is processed temporarily for the session and its assessment. It is never kept as a permanent voice recording.',
    },
    footer: {
      tagline:
        'Bilingual research web application · Beyond the Menu (English for Hospitality)',
      links: [
        { href: '#activities', label: 'Activities' },
        { href: '#start', label: 'Get started' },
      ],
      rights: 'English for hospitality · Speaking practice',
      backToTop: 'Back to top',
    },
  },
  id: {
    nav: {
      skipToContent: 'Langsung ke konten utama',
      primaryNavLabel: 'Navigasi utama',
      pageSectionsLabel: 'Bagian halaman',
      menuLabel: 'Buka menu',
      menuCloseLabel: 'Tutup menu',
      menuTitle: 'Menu',
      dashboardCta: 'Buka dasbor',
      links: {
        activities: 'Aktivitas',
        start: 'Memulai',
      },
    },
    hero: {
      titleLead: 'Melampaui',
      titleAccent: 'sekadar menu.',
      lead: 'i-serve adalah platform pembelajaran bahasa Inggris untuk mahasiswa perhotelan, yang dirancang untuk latihan berbicara berbantuan AI. Latih bahasa layanan nyata melalui skenario restoran yang kontekstual.',
      primaryCta: 'Daftar sebagai Mahasiswa',
      secondaryCta: 'Masuk',
      bilingualNote:
        'Antarmuka tersedia dalam bahasa Inggris dan Indonesia. Seluruh latihan berbicara tetap berbahasa Inggris.',
      availabilityNote:
        'Akun Mahasiswa dan Dosen sudah aktif. Latihan berjalan di dalam aplikasi setelah masuk; halaman ini tidak menjalankan AI langsung dan tidak melakukan penilaian.',
      serverLabel: 'Di dalam skenario',
      serverLine: 'Bahasa Inggris untuk saat tamu mengajukan pertanyaan.',
    },
    activities: {
      eyebrow: 'Aktivitas belajar',
      title: 'Apa yang akan Anda latih?',
      description:
        'Setiap skenario dapat menyediakan tiga jenis latihan berbicara.',
      items: [
        {
          id: 'conversation',
          name: 'AI Conversation',
          tag: 'Bermain peran',
          description:
            'Berlatih peran dalam percakapan layanan dengan tamu virtual.',
        },
        {
          id: 'activity',
          name: 'AI Activity',
          tag: 'Dengar & jawab',
          description: 'Dengarkan pertanyaan lisan dan jawab dengan suara.',
        },
        {
          id: 'vocab_focus',
          name: 'Vocab Focus',
          tag: 'Pelafalan',
          description: 'Latih kosakata dan pelafalan terhadap teks rujukan.',
        },
      ],
    },
    start: {
      eyebrow: 'Memulai',
      title: 'Mulai perjalanan belajar Anda.',
      description: 'Masuk, pilih unit, lalu buka skenario untuk memulai.',
      steps: [
        {
          step: '01',
          title: 'Buat akun atau masuk',
          detail: 'Pendaftaran publik membuat akun Mahasiswa.',
        },
        {
          step: '02',
          title: 'Pilih unit pembelajaran yang tersedia',
          detail: 'Buka unit yang diterbitkan dari katalog pembelajaran.',
        },
        {
          step: '03',
          title: 'Pilih skenario dan mulai berlatih',
          detail: 'Pilih aktivitas yang aktif pada skenario tersebut.',
        },
      ],
      primaryCta: 'Daftar sebagai Mahasiswa',
      secondaryCta: 'Masuk',
      privacyNote:
        'Saat latihan suara aktif, audio mahasiswa diproses sementara untuk sesi dan penilaiannya. Audio tidak pernah disimpan sebagai rekaman suara permanen.',
    },
    footer: {
      tagline:
        'Aplikasi web penelitian dwibahasa · Beyond the Menu (English for Hospitality)',
      links: [
        { href: '#activities', label: 'Aktivitas' },
        { href: '#start', label: 'Memulai' },
      ],
      rights: 'Bahasa Inggris perhotelan · Latihan berbicara',
      backToTop: 'Kembali ke atas',
    },
  },
};

export function getLandingCopy(locale: UiLocale): LandingCopy {
  return LANDING_COPY[locale];
}
