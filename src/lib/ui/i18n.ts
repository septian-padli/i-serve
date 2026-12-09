import type { UiLocale, UiRole } from './types';

export const DEFAULT_UI_LOCALE: UiLocale = 'en';

export const UI_LOCALES: readonly UiLocale[] = ['en', 'id'] as const;

export function isUiLocale(value: unknown): value is UiLocale {
  return value === 'en' || value === 'id';
}

export type PatternStatusKey =
  | 'draft'
  | 'published'
  | 'active'
  | 'inactive'
  | 'disabled'
  | 'unavailable'
  | 'pending'
  | 'processing'
  | 'stale'
  | 'in_progress'
  | 'completed'
  | 'finished'
  | 'ready'
  | 'eligible'
  | 'withheld'
  | 'interrupted'
  | 'cancelled'
  | 'failed'
  | 'error'
  | 'expired'
  | 'ineligible'
  | 'synthetic'
  | 'simulation'
  | 'info';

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
  patterns: {
    demoNotice: {
      syntheticTitle: string;
      syntheticBody: string;
      simulationTitle: string;
      simulationBody: string;
      unavailableTitle: string;
      unavailableBody: string;
      academicOpenTitle: string;
      academicOpenBody: string;
    };
    pagination: {
      label: string;
      previous: string;
      next: string;
      pageOf: string;
      itemsTotal: string;
      loadMore: string;
      loadingMore: string;
      allLoaded: string;
    };
    filterBar: {
      searchLabel: string;
      searchPlaceholder: string;
      reset: string;
      allOption: string;
    };
    confirmDialog: {
      cancel: string;
      confirm: string;
      processing: string;
    };
    table: {
      emptyTitle: string;
      emptyDescription: string;
      loadingLabel: string;
      errorTitle: string;
      errorDescription: string;
    };
    statuses: Record<PatternStatusKey, string>;
    practiceFrame: {
      simulationBadge: string;
      exitLabel: string;
      showContext: string;
      hideContext: string;
      exitConfirmTitle: string;
      exitConfirmDescription: string;
      exitConfirmAction: string;
      stayAction: string;
    };
    richText: {
      emptyContent: string;
      externalLinkCue: string;
      assetPlaceholderLabel: string;
      editTab: string;
      previewTab: string;
      addBlockLabel: string;
      moveUp: string;
      moveDown: string;
      removeBlock: string;
      blockContentLabel: string;
      headingLevelLabel: string;
      blockTypes: {
        paragraph: string;
        heading: string;
        bulletList: string;
        orderedList: string;
        blockquote: string;
        table: string;
        image: string;
        horizontalRule: string;
      };
      marksLabel: string;
      marks: {
        bold: string;
        italic: string;
        underline: string;
        strike: string;
        code: string;
      };
      linkUrlLabel: string;
      linkUrlPlaceholder: string;
      invalidHttpsError: string;
      listItemsHelper: string;
      tableHeadersLabel: string;
      tableRowsHelper: string;
      imageAssetLabel: string;
      imageAltLabel: string;
      imageTitleLabel: string;
      fallbackNotice: string;
      applyLabel: string;
      cancelLabel: string;
      insertLabel: string;
      removeLabel: string;
      invalidAssetIdError: string;
      tableActions: {
        addRow: string;
        addColumn: string;
        deleteRow: string;
        deleteColumn: string;
        deleteTable: string;
      };
    };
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
    patterns: {
      demoNotice: {
        syntheticTitle: 'Synthetic prototype data',
        syntheticBody:
          'Changes stay in memory for this session and reset when the page reloads. No learning or research records are persisted.',
        simulationTitle: 'Simulation mode: no AI or microphone connected',
        simulationBody:
          'Voice controls simulate session states locally without recording audio or contacting external providers.',
        unavailableTitle: 'Service unavailable in this prototype',
        unavailableBody:
          'This action requires an external service or backend endpoint that is not enabled yet.',
        academicOpenTitle: 'Academic rule pending confirmation',
        academicOpenBody:
          'Rubric weights, scoring thresholds, or retry limits remain open for researcher approval.',
      },
      pagination: {
        label: 'Pagination',
        previous: 'Previous',
        next: 'Next',
        pageOf: 'Page {page} of {totalPages}',
        itemsTotal: '{total} items',
        loadMore: 'Load more',
        loadingMore: 'Loading more...',
        allLoaded: 'All items shown',
      },
      filterBar: {
        searchLabel: 'Search',
        searchPlaceholder: 'Filter by title or keyword...',
        reset: 'Reset filters',
        allOption: 'All',
      },
      confirmDialog: {
        cancel: 'Cancel',
        confirm: 'Confirm',
        processing: 'Working...',
      },
      table: {
        emptyTitle: 'No matching records',
        emptyDescription:
          'Adjust your search or filters, or create a new entry when available.',
        loadingLabel: 'Loading records...',
        errorTitle: 'Unable to load records',
        errorDescription: 'An error occurred while preparing this table.',
      },
      statuses: {
        draft: 'Draft',
        published: 'Published',
        active: 'Active',
        inactive: 'Inactive',
        disabled: 'Disabled',
        unavailable: 'Unavailable',
        pending: 'Pending',
        processing: 'Processing',
        stale: 'Stale',
        in_progress: 'In progress',
        completed: 'Completed',
        finished: 'Finished',
        ready: 'Ready',
        eligible: 'Eligible',
        withheld: 'Withheld',
        interrupted: 'Interrupted',
        cancelled: 'Cancelled',
        failed: 'Failed',
        error: 'Error',
        expired: 'Expired',
        ineligible: 'Ineligible',
        synthetic: 'Synthetic',
        simulation: 'Simulation',
        info: 'Info',
      },
      practiceFrame: {
        simulationBadge: 'Simulation only',
        exitLabel: 'Exit practice',
        showContext: 'Show scenario context',
        hideContext: 'Hide scenario context',
        exitConfirmTitle: 'Leave current practice session?',
        exitConfirmDescription:
          'Leaving now discards local simulation progress for this session.',
        exitConfirmAction: 'Leave session',
        stayAction: 'Stay in session',
      },
      richText: {
        emptyContent: 'No learning material has been added yet.',
        externalLinkCue: 'Opens external HTTPS link in new tab',
        assetPlaceholderLabel: 'Learning image placeholder',
        editTab: 'Edit blocks',
        previewTab: 'Preview',
        addBlockLabel: 'Add block',
        moveUp: 'Move up',
        moveDown: 'Move down',
        removeBlock: 'Remove',
        blockContentLabel: 'Block content',
        headingLevelLabel: 'Heading level',
        blockTypes: {
          paragraph: 'Paragraph',
          heading: 'Heading',
          bulletList: 'Bullet list',
          orderedList: 'Numbered list',
          blockquote: 'Quote',
          table: 'Table',
          image: 'Image placeholder',
          horizontalRule: 'Divider',
        },
        marksLabel: 'Text style',
        marks: {
          bold: 'Bold',
          italic: 'Italic',
          underline: 'Underline',
          strike: 'Strikethrough',
          code: 'Inline code',
        },
        linkUrlLabel: 'Optional HTTPS link',
        linkUrlPlaceholder: 'https://example.org/resource',
        invalidHttpsError: 'External links must start with https://',
        listItemsHelper: 'Enter one list item per line.',
        tableHeadersLabel: 'Header cells (comma separated)',
        tableRowsHelper: 'Enter one row per line with comma-separated cells.',
        imageAssetLabel: 'Asset UUID (synthetic)',
        imageAltLabel: 'Alternative text (required for accessibility)',
        imageTitleLabel: 'Caption or title (optional)',
        fallbackNotice:
          'Structured block editor active (outputs canonical RichTextNode JSON; full Tiptap WYSIWYG pending package integration).',
        applyLabel: 'Apply',
        cancelLabel: 'Cancel',
        insertLabel: 'Insert',
        removeLabel: 'Remove link',
        invalidAssetIdError: 'Asset ID must be a valid UUID.',
        tableActions: {
          addRow: 'Add row',
          addColumn: 'Add column',
          deleteRow: 'Delete row',
          deleteColumn: 'Delete column',
          deleteTable: 'Delete table',
        },
      },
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
    patterns: {
      demoNotice: {
        syntheticTitle: 'Data prototipe sintetis',
        syntheticBody:
          'Perubahan hanya tersimpan di memori sesi ini dan diatur ulang saat halaman dimuat ulang. Tidak ada data pembelajaran atau riset yang disimpan permanen.',
        simulationTitle: 'Mode simulasi: tanpa AI atau mikrofon terhubung',
        simulationBody:
          'Kontrol suara menyimulasikan status sesi secara lokal tanpa merekam audio atau menghubungi penyedia eksternal.',
        unavailableTitle: 'Layanan belum tersedia pada prototipe ini',
        unavailableBody:
          'Tindakan ini memerlukan layanan eksternal atau endpoint backend yang belum diaktifkan.',
        academicOpenTitle: 'Aturan akademik menunggu konfirmasi',
        academicOpenBody:
          'Bobot rubrik, ambang skor, atau batas pengulangan masih menunggu persetujuan peneliti.',
      },
      pagination: {
        label: 'Paginasi',
        previous: 'Sebelumnya',
        next: 'Berikutnya',
        pageOf: 'Halaman {page} dari {totalPages}',
        itemsTotal: '{total} item',
        loadMore: 'Muat lebih banyak',
        loadingMore: 'Memuat...',
        allLoaded: 'Semua item ditampilkan',
      },
      filterBar: {
        searchLabel: 'Cari',
        searchPlaceholder: 'Saring berdasarkan judul atau kata kunci...',
        reset: 'Atur ulang filter',
        allOption: 'Semua',
      },
      confirmDialog: {
        cancel: 'Batal',
        confirm: 'Konfirmasi',
        processing: 'Memproses...',
      },
      table: {
        emptyTitle: 'Tidak ada data yang sesuai',
        emptyDescription:
          'Ubah kata kunci pencarian atau filter, atau buat entri baru bila tersedia.',
        loadingLabel: 'Memuat data...',
        errorTitle: 'Gagal memuat data',
        errorDescription: 'Terjadi kendala saat menyiapkan tabel ini.',
      },
      statuses: {
        draft: 'Draf',
        published: 'Terbit',
        active: 'Aktif',
        inactive: 'Nonaktif',
        disabled: 'Nonaktif',
        unavailable: 'Tidak tersedia',
        pending: 'Menunggu',
        processing: 'Diproses',
        stale: 'Kedaluwarsa',
        in_progress: 'Berlangsung',
        completed: 'Selesai',
        finished: 'Selesai',
        ready: 'Siap',
        eligible: 'Memenuhi syarat',
        withheld: 'Ditahan',
        interrupted: 'Terputus',
        cancelled: 'Dibatalkan',
        failed: 'Gagal',
        error: 'Galat',
        expired: 'Kedaluwarsa',
        ineligible: 'Belum memenuhi syarat',
        synthetic: 'Sintetis',
        simulation: 'Simulasi',
        info: 'Info',
      },
      practiceFrame: {
        simulationBadge: 'Hanya simulasi',
        exitLabel: 'Keluar latihan',
        showContext: 'Lihat konteks skenario',
        hideContext: 'Sembunyikan konteks skenario',
        exitConfirmTitle: 'Keluar dari sesi latihan?',
        exitConfirmDescription:
          'Keluar sekarang akan menghapus progres simulasi lokal pada sesi ini.',
        exitConfirmAction: 'Keluar sesi',
        stayAction: 'Tetap di sesi',
      },
      richText: {
        emptyContent: 'Belum ada materi pembelajaran yang ditambahkan.',
        externalLinkCue: 'Membuka tautan HTTPS eksternal di tab baru',
        assetPlaceholderLabel: 'Placeholder gambar materi',
        editTab: 'Edit blok',
        previewTab: 'Pratinjau',
        addBlockLabel: 'Tambah blok',
        moveUp: 'Naikkan',
        moveDown: 'Turunkan',
        removeBlock: 'Hapus',
        blockContentLabel: 'Isi blok',
        headingLevelLabel: 'Level judul',
        blockTypes: {
          paragraph: 'Paragraf',
          heading: 'Judul',
          bulletList: 'Daftar poin',
          orderedList: 'Daftar bernomor',
          blockquote: 'Kutipan',
          table: 'Tabel',
          image: 'Placeholder gambar',
          horizontalRule: 'Garis pemisah',
        },
        marksLabel: 'Gaya teks',
        marks: {
          bold: 'Tebal',
          italic: 'Miring',
          underline: 'Garis bawah',
          strike: 'Coret',
          code: 'Kode sebaris',
        },
        linkUrlLabel: 'Tautan HTTPS opsional',
        linkUrlPlaceholder: 'https://example.org/sumber',
        invalidHttpsError: 'Tautan eksternal harus diawali dengan https://',
        listItemsHelper: 'Masukkan satu item daftar per baris.',
        tableHeadersLabel: 'Sel header (pisahkan dengan koma)',
        tableRowsHelper:
          'Masukkan satu baris per baris teks dengan sel dipisahkan koma.',
        imageAssetLabel: 'UUID aset (sintetis)',
        imageAltLabel: 'Teks alternatif (wajib untuk aksesibilitas)',
        imageTitleLabel: 'Keterangan gambar (opsional)',
        fallbackNotice:
          'Editor blok terstruktur aktif (menghasilkan JSON RichTextNode kanonis; Tiptap WYSIWYG penuh menunggu integrasi paket).',
        applyLabel: 'Terapkan',
        cancelLabel: 'Batal',
        insertLabel: 'Sisipkan',
        removeLabel: 'Hapus tautan',
        invalidAssetIdError: 'ID aset harus berupa UUID yang valid.',
        tableActions: {
          addRow: 'Tambah baris',
          addColumn: 'Tambah kolom',
          deleteRow: 'Hapus baris',
          deleteColumn: 'Hapus kolom',
          deleteTable: 'Hapus tabel',
        },
      },
    },
  },
};

export function getUiCopy(locale: UiLocale): UiDictionary {
  return UI_DICTIONARY[locale];
}
