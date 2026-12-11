import type {
  StudentBannerRoute,
  StudentBannerTone,
} from '@/features/dashboard/types';
import type { UiLocale } from '@/lib/ui/types';

export interface BannerManagementCopy {
  pageTitle: string;
  pageDescription: string;
  navLabel: string;
  uiOnlyNoticeTitle: string;
  uiOnlyNoticeBody: string;
  addBannerAction: string;
  resetDefaultAction: string;
  savePreviewAction: string;
  savedPreviewFeedback: string;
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
    duplicateAction: string;
    removeAction: string;
    toneLabel: string;
    toneDescription: string;
    actionToggleLabel: string;
    actionToggleDescription: string;
    actionRouteLabel: string;
    contentTabsLabel: string;
    localeTabEn: string;
    localeTabId: string;
    badgeFieldLabel: string;
    badgePlaceholder: string;
    titleFieldLabel: string;
    titlePlaceholder: string;
    descriptionFieldLabel: string;
    descriptionPlaceholder: string;
    actionLabelField: string;
    actionLabelPlaceholder: string;
    altTextFieldLabel: string;
    altTextDescription: string;
    altTextPlaceholder: string;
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
    croppedBadge: (width: number, height: number) => string;
    errorInvalidType: string;
    errorTooLarge: string;
    errorLoadFailed: string;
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
      'Manage the 4:1 carousel slides shown on the student dashboard. Drag cards to reorder and crop uploaded artwork to 4:1.',
    navLabel: 'Banners',
    uiOnlyNoticeTitle: 'UI builder preview (no backend persistence yet)',
    uiOnlyNoticeBody:
      'Changes update the live student carousel preview in this browser session only. Reloading the page resets banners to the default fixtures.',
    addBannerAction: 'Add banner',
    resetDefaultAction: 'Reset defaults',
    savePreviewAction: 'Preview changes',
    savedPreviewFeedback:
      'Banner order and fields are reflected in the live preview above (local UI state only).',
    previewSectionTitle: 'Live student carousel preview',
    previewSectionDescription:
      'Displays active slides in repeater order using the same StudentBannerCarousel component shown to students.',
    previewLocaleLabel: 'Preview language',
    previewEmptyTitle: 'No active banners to display',
    previewEmptyDescription:
      'Enable at least one banner in the repeater below to preview the student dashboard carousel.',
    repeaterSectionTitle: 'Banner slides repeater',
    repeaterSectionDescription:
      'Drag the grip handle to reorder slides, upload 4:1 imagery, and edit English and Indonesian copy together.',
    repeaterCountSummary: (total, active) =>
      `${total} ${total === 1 ? 'slide' : 'slides'} · ${active} active`,
    repeaterEmptyTitle: 'No banner slides yet',
    repeaterEmptyDescription:
      'Add a banner slide to start configuring the student dashboard carousel.',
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
        'Only active banners appear in the student carousel.',
      expandLabel: 'Edit details',
      collapseLabel: 'Collapse',
      duplicateAction: 'Duplicate',
      removeAction: 'Remove',
      toneLabel: 'Editorial tone',
      toneDescription:
        'Sets the badge color and fallback background when no image is uploaded.',
      actionToggleLabel: 'Include CTA button',
      actionToggleDescription:
        'Adds a primary action button inside the left banner text block.',
      actionRouteLabel: 'Target student page',
      contentTabsLabel: 'Banner copy language',
      localeTabEn: 'English (EN)',
      localeTabId: 'Indonesian (ID)',
      badgeFieldLabel: 'Badge label',
      badgePlaceholder: 'e.g. Featured',
      titleFieldLabel: 'Headline',
      titlePlaceholder: 'e.g. Practice speaking Beyond the Menu',
      descriptionFieldLabel: 'Supporting description',
      descriptionPlaceholder:
        'Short 1–2 line summary displayed below the headline.',
      actionLabelField: 'CTA button label',
      actionLabelPlaceholder: 'e.g. Open learning catalog',
      altTextFieldLabel: 'Image alternative text',
      altTextDescription:
        'Leave blank for purely decorative artwork so screen readers skip it.',
      altTextPlaceholder: 'Describe meaningful visual details if needed',
    },
    imageField: {
      label: 'Banner image (4:1)',
      helperText:
        'Uploaded images are auto-cropped to 4:1 (1200 × 300 px) and can be shifted vertically or horizontally. Keep key visuals toward the right, as the left side has a light gradient scrim for text.',
      dropzoneIdle: 'Drag and drop an image here, or click to select',
      dropzoneActive: 'Drop image to auto-crop to 4:1...',
      dropzoneHint: 'Supports WEBP, PNG, JPG · Max 5 MB · Auto 4:1 crop',
      replaceAction: 'Replace image',
      adjustCropAction: 'Adjust 4:1 crop',
      removeImageAction: 'Remove image',
      croppedBadge: (width, height) => `${width} × ${height} px (4:1)`,
      errorInvalidType: 'Unsupported file type. Use WEBP, PNG, or JPG.',
      errorTooLarge: 'Image file exceeds the 5 MB limit.',
      errorLoadFailed: 'Unable to read the selected image file.',
      cropDialogTitle: 'Adjust 4:1 banner crop',
      cropDialogDescription:
        'Drag or resize the frame to choose which 4:1 section of the image appears on the student banner.',
      cropAreaAriaLabel: 'Banner 4:1 crop selection',
      resetCenterAction: 'Center 4:1',
      cancelCropAction: 'Cancel',
      applyCropAction: 'Apply 4:1 crop',
    },
    tones: {
      fuchsia: 'Brand Fuchsia',
      conversation: 'Conversation (Lavender)',
      'ai-activity': 'AI Activity (Mint)',
      'vocab-focus': 'Vocab Focus (Peach)',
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
      'Kelola slide carousel 4:1 yang tampil di dasbor mahasiswa. Seret kartu untuk mengubah urutan dan sesuaikan potongan gambar 4:1.',
    navLabel: 'Banner',
    uiOnlyNoticeTitle: 'Pratinjau UI builder (belum terhubung ke backend)',
    uiOnlyNoticeBody:
      'Perubahan langsung memperbarui pratinjau carousel di sesi peramban ini saja. Muat ulang halaman akan mengembalikan banner ke data bawaan.',
    addBannerAction: 'Tambah banner',
    resetDefaultAction: 'Reset bawaan',
    savePreviewAction: 'Perbarui pratinjau',
    savedPreviewFeedback:
      'Urutan dan isi banner telah tercermin pada pratinjau di atas (state UI lokal).',
    previewSectionTitle: 'Pratinjau langsung carousel mahasiswa',
    previewSectionDescription:
      'Menampilkan slide aktif sesuai urutan repeater menggunakan komponen StudentBannerCarousel yang sama dengan tampilan mahasiswa.',
    previewLocaleLabel: 'Bahasa pratinjau',
    previewEmptyTitle: 'Tidak ada banner aktif untuk ditampilkan',
    previewEmptyDescription:
      'Aktifkan minimal satu banner pada repeater di bawah untuk melihat pratinjau carousel mahasiswa.',
    repeaterSectionTitle: 'Repeater slide banner',
    repeaterSectionDescription:
      'Seret pegangan di sisi kiri untuk mengubah urutan, unggah gambar 4:1, dan isi teks bahasa Inggris serta Indonesia sekaligus.',
    repeaterCountSummary: (total, active) => `${total} slide · ${active} aktif`,
    repeaterEmptyTitle: 'Belum ada slide banner',
    repeaterEmptyDescription:
      'Tambahkan slide banner untuk mulai menyusun carousel dasbor mahasiswa.',
    item: {
      untitledLabel: 'Banner tanpa judul',
      orderLabel: (index) => `#${index + 1}`,
      dragHandleLabel: (index) =>
        `Seret untuk ubah urutan banner #${index + 1}`,
      moveUpLabel: 'Geser ke atas',
      moveDownLabel: 'Geser ke bawah',
      activeLabel: 'Aktif',
      inactiveLabel: 'Disembunyikan',
      activeToggleLabel: 'Tampilkan di dasbor mahasiswa',
      activeToggleDescription:
        'Hanya banner aktif yang muncul di carousel mahasiswa.',
      expandLabel: 'Ubah detail',
      collapseLabel: 'Tutup',
      duplicateAction: 'Duplikat',
      removeAction: 'Hapus',
      toneLabel: 'Nada visual',
      toneDescription:
        'Menentukan warna badge dan latar belakang cadangan jika gambar belum diunggah.',
      actionToggleLabel: 'Sertakan tombol CTA',
      actionToggleDescription:
        'Menampilkan tombol aksi utama di bawah deskripsi banner.',
      actionRouteLabel: 'Halaman tujuan mahasiswa',
      contentTabsLabel: 'Bahasa konten banner',
      localeTabEn: 'English (EN)',
      localeTabId: 'Indonesia (ID)',
      badgeFieldLabel: 'Label badge',
      badgePlaceholder: 'mis. Sorotan',
      titleFieldLabel: 'Judul utama',
      titlePlaceholder: 'mis. Latihan berbicara Beyond the Menu',
      descriptionFieldLabel: 'Deskripsi singkat',
      descriptionPlaceholder: 'Ringkasan 1–2 baris yang tampil di bawah judul.',
      actionLabelField: 'Teks tombol CTA',
      actionLabelPlaceholder: 'mis. Buka katalog pembelajaran',
      altTextFieldLabel: 'Teks alternatif gambar (alt)',
      altTextDescription:
        'Kosongkan untuk gambar dekoratif agar pembaca layar melewatinya.',
      altTextPlaceholder: 'Jelaskan detail visual penting jika diperlukan',
    },
    imageField: {
      label: 'Gambar banner (4:1)',
      helperText:
        'Gambar yang diunggah otomatis dipotong ke rasio 4:1 (1200 × 300 px) dan posisinya dapat digeser. Letakkan fokus visual di sisi kanan karena sisi kiri tertutup gradasi terang untuk teks.',
      dropzoneIdle: 'Seret & lepas gambar ke sini, atau klik untuk memilih',
      dropzoneActive: 'Lepaskan gambar untuk dipotong otomatis 4:1...',
      dropzoneHint:
        'Mendukung WEBP, PNG, JPG · Maks 5 MB · Potong otomatis 4:1',
      replaceAction: 'Ganti gambar',
      adjustCropAction: 'Geser potongan 4:1',
      removeImageAction: 'Hapus gambar',
      croppedBadge: (width, height) => `${width} × ${height} px (4:1)`,
      errorInvalidType:
        'Format file tidak didukung. Gunakan WEBP, PNG, atau JPG.',
      errorTooLarge: 'Ukuran gambar melebihi batas 5 MB.',
      errorLoadFailed: 'Gagal membaca file gambar yang dipilih.',
      cropDialogTitle: 'Sesuaikan potongan banner 4:1',
      cropDialogDescription:
        'Geser atau ubah ukuran bingkai untuk memilih bagian gambar 4:1 yang akan tampil di banner mahasiswa.',
      cropAreaAriaLabel: 'Area pemilihan potong banner 4:1',
      resetCenterAction: 'Tengahkan 4:1',
      cancelCropAction: 'Batal',
      applyCropAction: 'Terapkan potongan 4:1',
    },
    tones: {
      fuchsia: 'Fuchsia Utama',
      conversation: 'Conversation (Lavender)',
      'ai-activity': 'AI Activity (Mint)',
      'vocab-focus': 'Vocab Focus (Peach)',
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
