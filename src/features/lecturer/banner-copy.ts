import type {
  StudentBannerRoute,
  StudentBannerTone,
} from '@/features/dashboard/types';
import type { UiLocale } from '@/lib/ui/types';

export interface BannerManagementCopy {
  pageTitle: string;
  pageDescription: string;
  navLabel: string;
  addBannerAction: string;
  saveChangesAction: string;
  savingLabel: string;
  discardChangesAction: string;
  unsavedChangesNotice: string;
  limitReachedMessage: string;
  loadingLabel: string;
  loadErrorTitle: string;
  loadErrorDescription: string;
  retryAction: string;
  saveSuccessMessage: string;
  saveErrorFallback: string;
  discardErrorFallback: string;
  deleteDialogTitle: string;
  deleteDialogDescription: string;
  deleteConfirmAction: string;
  deleteErrorFallback: string;
  previewSectionTitle: string;
  previewSectionDescription: string;
  previewLocaleLabel: string;
  previewEmptyTitle: string;
  previewEmptyDescription: string;
  repeaterSectionTitle: string;
  repeaterSectionDescription: string;
  repeaterCountSummary: (total: number, active: number) => string;
  repeaterEmptyTitle: string;
  repeaterEmptyDescription: string;
  item: {
    untitledLabel: string;
    orderLabel: (index: number) => string;
    dragHandleLabel: (index: number) => string;
    moveUpLabel: string;
    moveDownLabel: string;
    activeLabel: string;
    inactiveLabel: string;
    activeToggleLabel: string;
    activeToggleDescription: string;
    expandLabel: string;
    collapseLabel: string;
    unsavedLabel: string;
    duplicateAction: string;
    removeAction: string;
    toneLabel: string;
    toneDescription: string;
    textSectionTitle: string;
    textSectionDescription: string;
    contentTabsLabel: string;
    localeTabEn: string;
    localeTabId: string;
    badgeFieldLabel: string;
    badgePlaceholder: string;
    titleFieldLabel: string;
    titlePlaceholder: string;
    descriptionFieldLabel: string;
    descriptionPlaceholder: string;
    actionToggleLabel: string;
    actionToggleDescription: string;
    actionLabelEnField: string;
    actionLabelIdField: string;
    actionLabelPlaceholderEn: string;
    actionLabelPlaceholderId: string;
    actionRouteLabel: string;
    actionCustomOption: string;
    actionCustomHrefLabel: string;
    actionCustomHrefPlaceholder: string;
    actionCustomHrefHint: string;
    actionCustomHrefError: string;
    actionOpenInNewTabLabel: string;
    altTextSectionLabel: string;
    altTextDescription: string;
    altTextEnLabel: string;
    altTextIdLabel: string;
    altTextPlaceholderEn: string;
    altTextPlaceholderId: string;
  };
  imageField: {
    label: string;
    helperText: string;
    dropzoneIdle: string;
    dropzoneActive: string;
    dropzoneHint: string;
    replaceAction: string;
    adjustCropAction: string;
    removeImageAction: string;
    removeDialogTitle: string;
    removeDialogDescription: string;
    removeConfirmAction: string;
    croppedBadge: (width: number, height: number) => string;
    uploadingLabel: string;
    errorInvalidType: string;
    errorTooLarge: string;
    errorLoadFailed: string;
    errorUploadFailed: string;
    errorRemoveFailed: string;
    cropDialogTitle: string;
    cropDialogDescription: string;
    cropAreaAriaLabel: string;
    resetCenterAction: string;
    cancelCropAction: string;
    applyCropAction: string;
  };
  tones: Record<StudentBannerTone, string>;
  routes: Record<StudentBannerRoute, string>;
}

const COPY: Record<UiLocale, BannerManagementCopy> = {
  en: {
    pageTitle: 'Student Banners',
    pageDescription:
      'Manage the banners shown at the top of the student dashboard. Reorder slides, edit English and Indonesian text, and upload 4:1 images.',
    navLabel: 'Banners',
    addBannerAction: 'Add banner',
    saveChangesAction: 'Save changes',
    savingLabel: 'Saving...',
    discardChangesAction: 'Discard changes',
    unsavedChangesNotice: 'You have unsaved banner changes.',
    limitReachedMessage:
      'You can show up to 5 banners. Delete one to add another.',
    loadingLabel: 'Loading banners...',
    loadErrorTitle: 'Could not load banners',
    loadErrorDescription: 'Check your connection and try again.',
    retryAction: 'Try again',
    saveSuccessMessage: 'Banner changes saved.',
    saveErrorFallback:
      'Could not save the banner changes. Check your connection and try again.',
    discardErrorFallback:
      'Could not discard changes. Check your connection and try again.',
    deleteDialogTitle: 'Delete this banner?',
    deleteDialogDescription:
      'The banner and its image will be permanently deleted. This cannot be undone.',
    deleteConfirmAction: 'Delete banner',
    deleteErrorFallback: 'Could not delete the banner. Try again.',
    previewSectionTitle: 'Student dashboard preview',
    previewSectionDescription:
      'Shows active slides in the order below, matching what students see on their dashboard.',
    previewLocaleLabel: 'Preview language',
    previewEmptyTitle: 'No active banners to display',
    previewEmptyDescription:
      'Turn on at least one banner below to preview it here.',
    repeaterSectionTitle: 'Banner slides',
    repeaterSectionDescription:
      'Drag a card by the grip handle on the left to reorder, or use the arrow buttons.',
    repeaterCountSummary: (total, active) =>
      `${total} ${total === 1 ? 'slide' : 'slides'} · ${active} active`,
    repeaterEmptyTitle: 'No banner slides yet',
    repeaterEmptyDescription:
      'Add your first banner slide to set up the student dashboard carousel.',
    item: {
      untitledLabel: 'Untitled banner',
      orderLabel: (index) => `#${index + 1}`,
      dragHandleLabel: (index) => `Drag to reorder banner #${index + 1}`,
      moveUpLabel: 'Move banner up',
      moveDownLabel: 'Move banner down',
      activeLabel: 'Active',
      inactiveLabel: 'Hidden',
      activeToggleLabel: 'Show on student dashboard',
      activeToggleDescription:
        'Hidden banners stay saved here without appearing to students.',
      expandLabel: 'Edit',
      collapseLabel: 'Collapse',
      unsavedLabel: 'Unsaved',
      duplicateAction: 'Duplicate',
      removeAction: 'Remove',
      toneLabel: 'Color theme',
      toneDescription:
        'Sets the badge color and background when no image is uploaded.',
      textSectionTitle: 'Banner text',
      textSectionDescription:
        'Write the badge, headline, and summary shown on the left side of the banner.',
      contentTabsLabel: 'Banner text language',
      localeTabEn: 'EN',
      localeTabId: 'ID',
      badgeFieldLabel: 'Badge label (optional)',
      badgePlaceholder: 'e.g. Featured · leave blank to hide',
      titleFieldLabel: 'Headline',
      titlePlaceholder: 'e.g. Practice speaking Beyond the Menu',
      descriptionFieldLabel: 'Short summary',
      descriptionPlaceholder: '1–2 lines displayed below the headline',
      actionToggleLabel: 'Include action button',
      actionToggleDescription:
        'Adds a button below the summary to send students to a page.',
      actionLabelEnField: 'Button label (EN)',
      actionLabelIdField: 'Button label (ID)',
      actionLabelPlaceholderEn: 'e.g. Open learning catalog',
      actionLabelPlaceholderId: 'mis. Buka katalog pembelajaran',
      actionRouteLabel: 'Button destination',
      actionCustomOption: 'Custom link (URL or path)',
      actionCustomHrefLabel: 'Custom URL or path',
      actionCustomHrefPlaceholder: 'https://example.com or /app/learning',
      actionCustomHrefHint:
        'Use a full https:// URL or an internal path starting with /.',
      actionCustomHrefError:
        'Enter a valid http(s):// URL or a path starting with /.',
      actionOpenInNewTabLabel: 'Open link in a new tab',
      altTextSectionLabel: 'Image description (alt text, optional)',
      altTextDescription:
        'Helps screen readers describe the image. Leave blank for decorative art.',
      altTextEnLabel: 'Alt text (EN)',
      altTextIdLabel: 'Alt text (ID)',
      altTextPlaceholderEn: 'Describe key visual details in English',
      altTextPlaceholderId:
        'Jelaskan detail visual penting dalam bahasa Indonesia',
    },
    imageField: {
      label: 'Banner image (4:1)',
      helperText:
        'Images are cropped to 4:1 (1200 × 300 px). Place the main subject on the right so it stays clear of the text on the left.',
      dropzoneIdle: 'Drag and drop an image here, or click to select',
      dropzoneActive: 'Drop image to crop to 4:1...',
      dropzoneHint: 'WEBP, PNG, or JPG · Max 8 MB',
      replaceAction: 'Replace image',
      adjustCropAction: 'Adjust crop',
      removeImageAction: 'Remove image',
      removeDialogTitle: 'Remove this banner image?',
      removeDialogDescription:
        'The uploaded image will be removed immediately. The banner will keep its text and fall back to its color theme.',
      removeConfirmAction: 'Remove image',
      croppedBadge: (width, height) => `${width} × ${height} px (4:1)`,
      uploadingLabel: 'Uploading image...',
      errorInvalidType: 'Unsupported file type. Use WEBP, PNG, or JPG.',
      errorTooLarge: 'Image file exceeds the 8 MB limit.',
      errorLoadFailed: 'Could not read the selected image.',
      errorUploadFailed: 'Could not upload the image. Try again.',
      errorRemoveFailed: 'Could not remove the image. Try again.',
      cropDialogTitle: 'Adjust 4:1 banner crop',
      cropDialogDescription:
        'Drag or resize the frame to choose which part of the image appears on the banner.',
      cropAreaAriaLabel: 'Banner 4:1 crop selection',
      resetCenterAction: 'Center frame',
      cancelCropAction: 'Cancel',
      applyCropAction: 'Apply crop',
    },
    tones: {
      fuchsia: 'Brand Fuchsia',
      conversation: 'Lavender (Meet the Guest)',
      'ai-activity': 'Mint (Catch the Point)',
      'vocab-focus': 'Peach (Language Boost)',
    },
    routes: {
      '/app/learning': 'Learning Catalog (/app/learning)',
      '/app/history': 'Learning History (/app/history)',
      '/app/settings': 'Account Settings (/app/settings)',
    },
  },
  id: {
    pageTitle: 'Banner Mahasiswa',
    pageDescription:
      'Atur banner yang tampil di bagian atas dasbor mahasiswa. Ubah urutan slide, sunting teks bahasa Inggris dan Indonesia, lalu unggah gambar 4:1.',
    navLabel: 'Banner',
    addBannerAction: 'Tambah banner',
    saveChangesAction: 'Simpan perubahan',
    savingLabel: 'Menyimpan...',
    discardChangesAction: 'Batalkan perubahan',
    unsavedChangesNotice: 'Ada perubahan banner yang belum disimpan.',
    limitReachedMessage:
      'Maksimal 5 banner dapat ditampilkan. Hapus salah satu untuk menambah banner baru.',
    loadingLabel: 'Memuat banner...',
    loadErrorTitle: 'Gagal memuat banner',
    loadErrorDescription: 'Periksa koneksi Anda lalu coba lagi.',
    retryAction: 'Coba lagi',
    saveSuccessMessage: 'Perubahan banner berhasil disimpan.',
    saveErrorFallback:
      'Gagal menyimpan perubahan banner. Periksa koneksi lalu coba lagi.',
    discardErrorFallback:
      'Gagal membatalkan perubahan. Periksa koneksi lalu coba lagi.',
    deleteDialogTitle: 'Hapus banner ini?',
    deleteDialogDescription:
      'Banner dan gambarnya akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.',
    deleteConfirmAction: 'Hapus banner',
    deleteErrorFallback: 'Gagal menghapus banner. Coba lagi.',
    previewSectionTitle: 'Pratinjau dasbor mahasiswa',
    previewSectionDescription:
      'Menampilkan slide yang aktif sesuai urutan di bawah, sama seperti tampilan yang dilihat mahasiswa.',
    previewLocaleLabel: 'Bahasa pratinjau',
    previewEmptyTitle: 'Belum ada banner aktif',
    previewEmptyDescription:
      'Aktifkan minimal satu banner di bawah untuk melihat pratinjaunya di sini.',
    repeaterSectionTitle: 'Daftar slide banner',
    repeaterSectionDescription:
      'Seret kartu lewat ikon pegangan di kiri untuk mengubah urutan, atau gunakan tombol panah.',
    repeaterCountSummary: (total, active) => `${total} slide · ${active} aktif`,
    repeaterEmptyTitle: 'Belum ada slide banner',
    repeaterEmptyDescription:
      'Tambahkan banner pertama untuk mulai menyusun carousel dasbor mahasiswa.',
    item: {
      untitledLabel: 'Banner tanpa judul',
      orderLabel: (index) => `#${index + 1}`,
      dragHandleLabel: (index) =>
        `Seret untuk ubah urutan banner #${index + 1}`,
      moveUpLabel: 'Geser ke atas',
      moveDownLabel: 'Geser ke bawah',
      activeLabel: 'Aktif',
      inactiveLabel: 'Tersembunyi',
      activeToggleLabel: 'Tampilkan di dasbor mahasiswa',
      activeToggleDescription:
        'Banner tersembunyi tetap tersimpan di sini tanpa muncul di halaman mahasiswa.',
      expandLabel: 'Ubah',
      collapseLabel: 'Tutup',
      unsavedLabel: 'Belum disimpan',
      duplicateAction: 'Duplikat',
      removeAction: 'Hapus',
      toneLabel: 'Tema warna',
      toneDescription:
        'Menentukan warna badge dan latar belakang saat banner tidak memakai gambar.',
      textSectionTitle: 'Teks banner',
      textSectionDescription:
        'Isi label badge, judul, dan ringkasan yang tampil di sisi kiri banner.',
      contentTabsLabel: 'Bahasa teks banner',
      localeTabEn: 'EN',
      localeTabId: 'ID',
      badgeFieldLabel: 'Label badge (opsional)',
      badgePlaceholder: 'mis. Sorotan · kosongkan jika tanpa badge',
      titleFieldLabel: 'Judul banner',
      titlePlaceholder: 'mis. Latihan berbicara Beyond the Menu',
      descriptionFieldLabel: 'Deskripsi singkat',
      descriptionPlaceholder: 'Ringkasan 1–2 baris yang tampil di bawah judul',
      actionToggleLabel: 'Tampilkan tombol aksi',
      actionToggleDescription:
        'Menambah tombol di bawah deskripsi untuk mengarahkan mahasiswa ke halaman tujuan.',
      actionLabelEnField: 'Teks tombol (EN)',
      actionLabelIdField: 'Teks tombol (ID)',
      actionLabelPlaceholderEn: 'e.g. Open learning catalog',
      actionLabelPlaceholderId: 'mis. Buka katalog pembelajaran',
      actionRouteLabel: 'Tujuan tautan',
      actionCustomOption: 'Tautan kustom (URL atau path)',
      actionCustomHrefLabel: 'URL atau path tujuan',
      actionCustomHrefPlaceholder: 'https://contoh.com atau /app/learning',
      actionCustomHrefHint:
        'Gunakan alamat lengkap (https://...) atau path internal yang diawali /.',
      actionCustomHrefError:
        'Masukkan URL http(s):// yang valid atau path internal yang diawali /.',
      actionOpenInNewTabLabel: 'Buka tautan di tab baru',
      altTextSectionLabel: 'Deskripsi gambar (alt text, opsional)',
      altTextDescription:
        'Membantu pembaca layar menjelaskan isi gambar. Kosongkan jika gambar hanya dekorasi.',
      altTextEnLabel: 'Alt text (EN)',
      altTextIdLabel: 'Alt text (ID)',
      altTextPlaceholderEn: 'Jelaskan visual utama dalam bahasa Inggris',
      altTextPlaceholderId: 'Jelaskan visual utama dalam bahasa Indonesia',
    },
    imageField: {
      label: 'Gambar banner (4:1)',
      helperText:
        'Gambar otomatis dipotong ke rasio 4:1 (1200 × 300 px). Letakkan objek utama di sisi kanan agar tidak tertutup teks di sisi kiri.',
      dropzoneIdle: 'Seret gambar ke sini, atau klik untuk memilih file',
      dropzoneActive: 'Lepaskan gambar untuk dipotong ke 4:1...',
      dropzoneHint: 'WEBP, PNG, atau JPG · Maks. 8 MB',
      replaceAction: 'Ganti gambar',
      adjustCropAction: 'Atur potongan',
      removeImageAction: 'Hapus gambar',
      removeDialogTitle: 'Hapus gambar banner ini?',
      removeDialogDescription:
        'Gambar yang diunggah akan langsung dihapus. Teks banner tetap tersimpan dan latar kembali ke tema warnanya.',
      removeConfirmAction: 'Hapus gambar',
      croppedBadge: (width, height) => `${width} × ${height} px (4:1)`,
      uploadingLabel: 'Mengunggah gambar...',
      errorInvalidType:
        'Format file tidak didukung. Gunakan WEBP, PNG, atau JPG.',
      errorTooLarge: 'Ukuran gambar melebihi batas 8 MB.',
      errorLoadFailed: 'File gambar yang dipilih tidak dapat dibaca.',
      errorUploadFailed: 'Gagal mengunggah gambar. Coba lagi.',
      errorRemoveFailed: 'Gagal menghapus gambar. Coba lagi.',
      cropDialogTitle: 'Sesuaikan potongan gambar 4:1',
      cropDialogDescription:
        'Geser atau ubah ukuran bingkai untuk memilih bagian gambar yang tampil di banner.',
      cropAreaAriaLabel: 'Area pemilihan potongan banner 4:1',
      resetCenterAction: 'Posisikan di tengah',
      cancelCropAction: 'Batal',
      applyCropAction: 'Terapkan potongan',
    },
    tones: {
      fuchsia: 'Fuchsia (Utama)',
      conversation: 'Lavender (Meet the Guest)',
      'ai-activity': 'Mint (Catch the Point)',
      'vocab-focus': 'Peach (Language Boost)',
    },
    routes: {
      '/app/learning': 'Katalog Pembelajaran (/app/learning)',
      '/app/history': 'Riwayat Pembelajaran (/app/history)',
      '/app/settings': 'Pengaturan Akun (/app/settings)',
    },
  },
};

export function getBannerManagementCopy(
  locale: UiLocale,
): BannerManagementCopy {
  return COPY[locale];
}
