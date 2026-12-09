import type { UiLocale, UiRole } from './types';

export const DEFAULT_UI_LOCALE: UiLocale = 'en';

export const UI_LOCALES: readonly UiLocale[] = ['en', 'id'] as const;

export function isUiLocale(value: unknown): value is UiLocale {
  return value === 'en' || value === 'id';
}

export interface UiDictionary {
  brand: {
    codename: string;
    moduleName: string;
    academicNote: string;
  };
  locale: {
    label: string;
    english: string;
    indonesian: string;
  };
  roles: Record<UiRole, string>;
  actions: {
    skipToContent: string;
    openMenu: string;
    closeMenu: string;
    collapseSidebar: string;
    expandSidebar: string;
    signIn: string;
    register: string;
    signOut: string;
    retry: string;
    back: string;
    requiredIndicator: string;
  };
  landmarks: {
    primaryNav: string;
    mobileNav: string;
    sidebarNav: string;
    breadcrumb: string;
    accountControls: string;
  };
  nav: {
    student: {
      home: string;
      learning: string;
      history: string;
      settings: string;
    };
    lecturer: {
      dashboard: string;
      learning: string;
      users: string;
      results: string;
      settings: string;
    };
    comingSoon: string;
  };
  states: {
    loadingDefault: string;
    emptyDefaultTitle: string;
    emptyDefaultDescription: string;
    errorDefaultTitle: string;
    errorDefaultDescription: string;
  };
  statuses: {
    draft: string;
    published: string;
    active: string;
    inactive: string;
  };
}

// Locale persistence remains OPEN (O-09); components accept controlled locale state.
const UI_DICTIONARY: Record<UiLocale, UiDictionary> = {
  en: {
    brand: {
      codename: 'i-serve',
      moduleName: 'Beyond the Menu',
      academicNote: 'English for Hospitality learning application.',
    },
    locale: {
      label: 'Interface language',
      english: 'EN',
      indonesian: 'ID',
    },
    roles: {
      student: 'Student',
      lecturer: 'Lecturer',
    },
    actions: {
      skipToContent: 'Skip to main content',
      openMenu: 'Menu',
      closeMenu: 'Close menu',
      collapseSidebar: 'Collapse sidebar',
      expandSidebar: 'Expand sidebar',
      signIn: 'Sign in',
      register: 'Student registration',
      signOut: 'Sign out',
      retry: 'Try again',
      back: 'Back',
      requiredIndicator: 'Required',
    },
    landmarks: {
      primaryNav: 'Primary navigation',
      mobileNav: 'Mobile navigation',
      sidebarNav: 'Lecturer navigation',
      breadcrumb: 'Breadcrumb',
      accountControls: 'Account and language controls',
    },
    nav: {
      student: {
        home: 'Home',
        learning: 'Learning',
        history: 'History',
        settings: 'Settings',
      },
      lecturer: {
        dashboard: 'Dashboard',
        learning: 'Learning',
        users: 'Users',
        results: 'Results',
        settings: 'Settings',
      },
      comingSoon: 'Coming soon',
    },
    states: {
      loadingDefault: 'Loading content...',
      emptyDefaultTitle: 'Nothing here yet',
      emptyDefaultDescription: 'No items are available to show right now.',
      errorDefaultTitle: 'Unable to load content',
      errorDefaultDescription: 'An error occurred while loading this section.',
    },
    statuses: {
      draft: 'Draft',
      published: 'Published',
      active: 'Active',
      inactive: 'Inactive',
    },
  },
  id: {
    brand: {
      codename: 'i-serve',
      moduleName: 'Beyond the Menu',
      academicNote: 'Aplikasi pembelajaran English for Hospitality.',
    },
    locale: {
      label: 'Bahasa antarmuka',
      english: 'EN',
      indonesian: 'ID',
    },
    roles: {
      student: 'Mahasiswa',
      lecturer: 'Dosen',
    },
    actions: {
      skipToContent: 'Lewati ke konten utama',
      openMenu: 'Menu',
      closeMenu: 'Tutup menu',
      collapseSidebar: 'Ciutkan bilah samping',
      expandSidebar: 'Bentangkan bilah samping',
      signIn: 'Masuk',
      register: 'Registrasi mahasiswa',
      signOut: 'Keluar',
      retry: 'Coba lagi',
      back: 'Kembali',
      requiredIndicator: 'Wajib diisi',
    },
    landmarks: {
      primaryNav: 'Navigasi utama',
      mobileNav: 'Navigasi seluler',
      sidebarNav: 'Navigasi dosen',
      breadcrumb: 'Jejak navigasi',
      accountControls: 'Kontrol akun dan bahasa',
    },
    nav: {
      student: {
        home: 'Beranda',
        learning: 'Pembelajaran',
        history: 'Riwayat',
        settings: 'Pengaturan',
      },
      lecturer: {
        dashboard: 'Dasbor',
        learning: 'Pembelajaran',
        users: 'Pengguna',
        results: 'Hasil',
        settings: 'Pengaturan',
      },
      comingSoon: 'Segera hadir',
    },
    states: {
      loadingDefault: 'Memuat konten...',
      emptyDefaultTitle: 'Belum ada data',
      emptyDefaultDescription:
        'Belum ada item yang tersedia untuk ditampilkan.',
      errorDefaultTitle: 'Gagal memuat konten',
      errorDefaultDescription: 'Terjadi kendala saat memuat bagian ini.',
    },
    statuses: {
      draft: 'Draf',
      published: 'Terbit',
      active: 'Aktif',
      inactive: 'Nonaktif',
    },
  },
};

export function getUiCopy(locale: UiLocale): UiDictionary {
  return UI_DICTIONARY[locale];
}
