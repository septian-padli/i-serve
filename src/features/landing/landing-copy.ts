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
    titleLead: string;
    titleAccent: string;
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
    titleLead: string;
    titleAccent: string;
    description: string;
    steps: readonly {
      step: string;
      title: string;
      detail: string;
      icon: 'user' | 'book' | 'microphone';
    }[];
    closing: {
      titleLead: string;
      titleAccent: string;
      description: string;
    };
    primaryCta: string;
    secondaryCta: string;
    privacyNote: string;
  };
  footer: {
    tagline: string;
    links: readonly { href: string; label: string }[];
    legalNavLabel: string;
    legalLinks: readonly { href: '/privacy' | '/terms'; label: string }[];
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
      titleLead: 'Listen. Answer.',
      titleAccent: 'Be understood.',
      description:
        'What will you practise? Each scenario can offer three kinds of speaking practice.',
      items: [
        {
          id: 'conversation',
          name: 'Meet the Guest',
          tag: 'Role-play',
          description: 'Role-play a service exchange with a virtual guest.',
        },
        {
          id: 'activity',
          name: 'Catch the Point',
          tag: 'Listen & answer',
          description: 'Listen to spoken questions and answer them out loud.',
        },
        {
          id: 'vocab_focus',
          name: 'Language Boost',
          tag: 'Pronunciation',
          description:
            'Practise vocabulary and pronunciation against a reference text.',
        },
      ],
    },
    start: {
      eyebrow: 'Getting started',
      titleLead: 'Your journey',
      titleAccent: 'starts here.',
      description: 'Three simple steps to speaking with confidence.',
      steps: [
        {
          step: '01',
          title: 'Get connected.',
          detail: 'Create your account or sign in.',
          icon: 'user',
        },
        {
          step: '02',
          title: 'Find your path.',
          detail: 'Choose an available learning unit.',
          icon: 'book',
        },
        {
          step: '03',
          title: 'Speak with confidence.',
          detail: 'Select a scenario and start practising.',
          icon: 'microphone',
        },
      ],
      closing: {
        titleLead: 'Make your voice',
        titleAccent: 'heard.',
        description: 'Take your first step beyond the menu.',
      },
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
      legalNavLabel: 'Legal documents',
      legalLinks: [
        { href: '/privacy', label: 'Privacy Policy' },
        { href: '/terms', label: 'Terms of Service' },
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
      titleLead: 'Dengarkan. Jawab.',
      titleAccent: 'Dipahami.',
      description:
        'Apa yang akan Anda latih? Setiap skenario dapat menyediakan tiga jenis latihan berbicara.',
      items: [
        {
          id: 'conversation',
          name: 'Meet the Guest',
          tag: 'Bermain peran',
          description:
            'Berlatih peran dalam percakapan layanan dengan tamu virtual.',
        },
        {
          id: 'activity',
          name: 'Catch the Point',
          tag: 'Dengar & jawab',
          description: 'Dengarkan pertanyaan lisan dan jawab dengan suara.',
        },
        {
          id: 'vocab_focus',
          name: 'Language Boost',
          tag: 'Pelafalan',
          description: 'Latih kosakata dan pelafalan terhadap teks rujukan.',
        },
      ],
    },
    start: {
      eyebrow: 'Memulai',
      titleLead: 'Perjalanan Anda',
      titleAccent: 'dimulai di sini.',
      description:
        'Tiga langkah sederhana untuk berbicara dengan percaya diri.',
      steps: [
        {
          step: '01',
          title: 'Terhubung.',
          detail: 'Buat akun atau masuk.',
          icon: 'user',
        },
        {
          step: '02',
          title: 'Temukan jalur Anda.',
          detail: 'Pilih unit pembelajaran yang tersedia.',
          icon: 'book',
        },
        {
          step: '03',
          title: 'Bicaralah dengan percaya diri.',
          detail: 'Pilih skenario dan mulai berlatih.',
          icon: 'microphone',
        },
      ],
      closing: {
        titleLead: 'Buat suara Anda',
        titleAccent: 'didengar.',
        description: 'Ambil langkah pertama Anda melampaui menu.',
      },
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
      legalNavLabel: 'Dokumen legal',
      legalLinks: [
        { href: '/privacy', label: 'Kebijakan Privasi' },
        { href: '/terms', label: 'Ketentuan Layanan' },
      ],
      rights: 'Bahasa Inggris perhotelan · Latihan berbicara',
      backToTop: 'Kembali ke atas',
    },
  },
};

export function getLandingCopy(locale: UiLocale): LandingCopy {
  return LANDING_COPY[locale];
}
