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
  legal: {
    navLabel: string;
    privacyPolicy: string;
    termsOfService: string;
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
    close: string;
    collapseSidebar: string;
    expandSidebar: string;
    signIn: string;
    register: string;
    signOut: string;
    signOutConfirmTitle: string;
    signOutConfirmDescription: string;
    retry: string;
    back: string;
    requiredIndicator: string;
    settings: string;
    dismissDialog: string;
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
      banners: string;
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
    notFoundTitle: string;
    notFoundDescription: string;
    errorRecoveryDescription: string;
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
      first: string;
      last: string;
      pageOf: string;
      itemsTotal: string;
      loadMore: string;
      loadingMore: string;
      allLoaded: string;
      retry: string;
      pageSize: string;
      rangeOf: string;
    };
    filterBar: {
      searchLabel: string;
      searchPlaceholder: string;
      reset: string;
      allOption: string;
      filters: string;
      apply: string;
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
      columns: string;
      showColumn: string;
      expandRow: string;
      collapseRow: string;
      sortAscending: string;
      sortDescending: string;
      sortedAscending: string;
      sortedDescending: string;
      selectRow: string;
      selectAllRows: string;
      selectedCount: string;
      refreshing: string;
    };
    statuses: Record<PatternStatusKey, string>;
    practiceFrame: {
      simulationBadge: string;
      exitLabel: string;
      exitCompactLabel: string;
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
    audioPlayer: {
      defaultLabel: string;
      play: string;
      pause: string;
      replay: string;
      replayDisabled: string;
      seek: string;
      seekDisabled: string;
      mute: string;
      unmute: string;
      volume: string;
      playbackRate: string;
      playbackRateValue: string;
      loading: string;
      buffering: string;
      unknownDuration: string;
      timeSeparator: string;
      errorGeneric: string;
      errorNetwork: string;
      errorDecode: string;
      errorUnsupported: string;
      errorUnavailable: string;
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
    legal: {
      navLabel: 'Legal documents',
      privacyPolicy: 'Privacy Policy',
      termsOfService: 'Terms of Service',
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
      close: 'Close',
      collapseSidebar: 'Collapse sidebar',
      expandSidebar: 'Expand sidebar',
      signIn: 'Sign in',
      register: 'Student registration',
      signOut: 'Sign out',
      signOutConfirmTitle: 'Sign out of i-serve?',
      signOutConfirmDescription:
        'You will end your current session and return to the sign-in page.',
      retry: 'Try again',
      back: 'Back',
      requiredIndicator: 'Required',
      settings: 'Settings',
      dismissDialog: 'Close dialog',
    },
    landmarks: {
      primaryNav: 'Primary navigation',
      mobileNav: 'Mobile navigation',
      sidebarNav: 'Lecturer navigation',
      breadcrumb: 'Breadcrumb',
      accountControls: 'Account controls',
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
        banners: 'Banners',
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
      notFoundTitle: 'Page not found',
      notFoundDescription:
        'The page you requested does not exist or is no longer available.',
      errorRecoveryDescription:
        'We could not complete this request. Try again. If the problem continues, return home.',
    },
    statuses: {
      draft: 'Draft',
      published: 'Published',
      active: 'Active',
      inactive: 'Inactive',
    },
    patterns: {
      demoNotice: {
        syntheticTitle: 'Synthetic learning preview',
        syntheticBody:
          'Learning content, sessions and results use synthetic data. Changes stay in this browser session and reset on reload.',
        simulationTitle: 'Simulated voice practice',
        simulationBody:
          'Controls simulate practice states. No microphone audio is recorded and no AI service is connected.',
        unavailableTitle: 'Action unavailable',
        unavailableBody:
          'This action cannot be completed right now. Try again later.',
        academicOpenTitle: 'Assessment information',
        academicOpenBody:
          'Assessment details become available after the session is completed.',
      },
      pagination: {
        label: 'Pagination',
        previous: 'Previous',
        next: 'Next',
        first: 'First',
        last: 'Last',
        pageOf: 'Page {page} of {totalPages}',
        itemsTotal: '{total} items',
        loadMore: 'Load more',
        loadingMore: 'Loading more...',
        allLoaded: 'All items shown',
        retry: 'Retry loading',
        pageSize: 'Rows per page',
        rangeOf: '{from}-{to} of {total}',
      },
      filterBar: {
        searchLabel: 'Search',
        searchPlaceholder: 'Filter by title or keyword...',
        reset: 'Reset filters',
        allOption: 'All',
        filters: 'Filters',
        apply: 'Apply',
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
        columns: 'Columns',
        showColumn: 'Show {column}',
        expandRow: 'Expand row',
        collapseRow: 'Collapse row',
        sortAscending: 'Sort ascending: {column}',
        sortDescending: 'Sort descending: {column}',
        sortedAscending: '{column}, sorted ascending',
        sortedDescending: '{column}, sorted descending',
        selectRow: 'Select row',
        selectAllRows: 'Select all rows on this page',
        selectedCount: '{count} selected',
        refreshing: 'Refreshing records...',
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
        synthetic: 'Synthetic data',
        simulation: 'Simulation',
        info: 'Info',
      },
      practiceFrame: {
        simulationBadge: 'Simulation: no audio recorded',
        exitLabel: 'Exit practice',
        exitCompactLabel: 'Exit',
        showContext: 'Show scenario context',
        hideContext: 'Hide scenario context',
        exitConfirmTitle: 'Leave current practice session?',
        exitConfirmDescription:
          'Leaving now ends this practice attempt and returns you to the unit.',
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
        imageAssetLabel: 'Asset UUID',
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
      audioPlayer: {
        defaultLabel: 'Audio player',
        play: 'Play audio',
        pause: 'Pause audio',
        replay: 'Replay audio',
        replayDisabled: 'Playback complete',
        seek: 'Seek audio position',
        seekDisabled: 'Seeking is disabled for this audio',
        mute: 'Mute audio',
        unmute: 'Unmute audio',
        volume: 'Audio volume',
        playbackRate: 'Playback speed',
        playbackRateValue: 'Playback speed {rate}x',
        loading: 'Loading audio…',
        buffering: 'Buffering…',
        unknownDuration: 'Duration unknown',
        timeSeparator: '/',
        errorGeneric: 'Unable to play this audio.',
        errorNetwork: 'Network error while loading audio.',
        errorDecode: 'Audio format could not be decoded.',
        errorUnsupported: 'Audio source is unavailable or unsupported.',
        errorUnavailable: 'No audio source is available.',
      },
    },
  },
  id: {
    brand: {
      codename: 'i-serve',
      moduleName: 'Beyond the Menu',
      academicNote: 'Aplikasi pembelajaran English for Hospitality.',
    },
    legal: {
      navLabel: 'Dokumen legal',
      privacyPolicy: 'Kebijakan Privasi',
      termsOfService: 'Ketentuan Layanan',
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
      close: 'Tutup',
      collapseSidebar: 'Ciutkan bilah samping',
      expandSidebar: 'Bentangkan bilah samping',
      signIn: 'Masuk',
      register: 'Registrasi mahasiswa',
      signOut: 'Keluar',
      signOutConfirmTitle: 'Keluar dari i-serve?',
      signOutConfirmDescription:
        'Sesi Anda saat ini akan diakhiri dan Anda akan diarahkan kembali ke halaman masuk.',
      retry: 'Coba lagi',
      back: 'Kembali',
      requiredIndicator: 'Wajib diisi',
      settings: 'Pengaturan',
      dismissDialog: 'Tutup dialog',
    },
    landmarks: {
      primaryNav: 'Navigasi utama',
      mobileNav: 'Navigasi seluler',
      sidebarNav: 'Navigasi dosen',
      breadcrumb: 'Jejak navigasi',
      accountControls: 'Kontrol akun',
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
        banners: 'Banner',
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
      notFoundTitle: 'Halaman tidak ditemukan',
      notFoundDescription:
        'Halaman yang Anda minta tidak tersedia atau sudah dipindahkan.',
      errorRecoveryDescription:
        'Kami tidak dapat menyelesaikan permintaan ini. Coba lagi. Jika masalah berlanjut, kembali ke beranda.',
    },
    statuses: {
      draft: 'Draf',
      published: 'Terbit',
      active: 'Aktif',
      inactive: 'Nonaktif',
    },
    patterns: {
      demoNotice: {
        syntheticTitle: 'Pratinjau pembelajaran sintetis',
        syntheticBody:
          'Konten pembelajaran, sesi, dan hasil memakai data sintetis. Perubahan hanya berlaku dalam sesi peramban ini dan diatur ulang saat halaman dimuat ulang.',
        simulationTitle: 'Simulasi latihan suara',
        simulationBody:
          'Kontrol menyimulasikan status latihan. Tidak ada audio mikrofon yang direkam atau layanan AI yang terhubung.',
        unavailableTitle: 'Tindakan tidak tersedia',
        unavailableBody:
          'Tindakan ini belum dapat diselesaikan saat ini. Coba lagi nanti.',
        academicOpenTitle: 'Informasi penilaian',
        academicOpenBody: 'Rincian penilaian tersedia setelah sesi selesai.',
      },
      pagination: {
        label: 'Paginasi',
        previous: 'Sebelumnya',
        next: 'Berikutnya',
        first: 'Awal',
        last: 'Akhir',
        pageOf: 'Halaman {page} dari {totalPages}',
        itemsTotal: '{total} item',
        loadMore: 'Muat lebih banyak',
        loadingMore: 'Memuat...',
        allLoaded: 'Semua item ditampilkan',
        retry: 'Coba muat ulang',
        pageSize: 'Baris per halaman',
        rangeOf: '{from}-{to} dari {total}',
      },
      filterBar: {
        searchLabel: 'Cari',
        searchPlaceholder: 'Saring berdasarkan judul atau kata kunci...',
        reset: 'Atur ulang filter',
        allOption: 'Semua',
        filters: 'Filter',
        apply: 'Terapkan',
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
        columns: 'Kolom',
        showColumn: 'Tampilkan {column}',
        expandRow: 'Buka baris',
        collapseRow: 'Tutup baris',
        sortAscending: 'Urutkan naik: {column}',
        sortDescending: 'Urutkan turun: {column}',
        sortedAscending: '{column}, urut naik',
        sortedDescending: '{column}, urut turun',
        selectRow: 'Pilih baris',
        selectAllRows: 'Pilih semua baris di halaman ini',
        selectedCount: '{count} dipilih',
        refreshing: 'Menyegarkan data...',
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
        synthetic: 'Data sintetis',
        simulation: 'Simulasi',
        info: 'Info',
      },
      practiceFrame: {
        simulationBadge: 'Simulasi: tanpa rekaman audio',
        exitLabel: 'Keluar latihan',
        exitCompactLabel: 'Keluar',
        showContext: 'Lihat konteks skenario',
        hideContext: 'Sembunyikan konteks skenario',
        exitConfirmTitle: 'Keluar dari sesi latihan?',
        exitConfirmDescription:
          'Keluar sekarang akan mengakhiri sesi latihan ini dan kembali ke unit.',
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
        imageAssetLabel: 'UUID aset',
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
      audioPlayer: {
        defaultLabel: 'Pemutar audio',
        play: 'Putar audio',
        pause: 'Jeda audio',
        replay: 'Putar ulang audio',
        replayDisabled: 'Pemutaran selesai',
        seek: 'Geser posisi audio',
        seekDisabled: 'Menggeser posisi dinonaktifkan untuk audio ini',
        mute: 'Bisukan audio',
        unmute: 'Bunyikan audio',
        volume: 'Volume audio',
        playbackRate: 'Kecepatan putar',
        playbackRateValue: 'Kecepatan putar {rate}x',
        loading: 'Memuat audio…',
        buffering: 'Menyangga audio…',
        unknownDuration: 'Durasi belum diketahui',
        timeSeparator: '/',
        errorGeneric: 'Audio tidak dapat diputar.',
        errorNetwork: 'Kesalahan jaringan saat memuat audio.',
        errorDecode: 'Format audio tidak dapat diproses.',
        errorUnsupported: 'Sumber audio tidak tersedia atau tidak didukung.',
        errorUnavailable: 'Sumber audio belum tersedia.',
      },
    },
  },
};

export function getUiCopy(locale: UiLocale): UiDictionary {
  return UI_DICTIONARY[locale];
}
