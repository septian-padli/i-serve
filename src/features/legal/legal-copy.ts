import type { UiLocale } from '@/lib/ui/types';
import type { LegalDocumentId } from '@/contracts/dto/legal';

export type { LegalDocumentId } from '@/contracts/dto/legal';

export interface LegalDocumentCopy {
  id: LegalDocumentId;
  path: '/privacy' | '/terms';
  eyebrow: string;
  titleLead: string;
  titleAccent: string;
  description: string;
  updatedLabel: string;
  tocLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  relatedLabel: string;
  relatedTitle: string;
  relatedHref: '/privacy' | '/terms';
  backHomeLabel: string;
}

export interface LegalEditorCopy {
  card: {
    title: string;
    description: string;
    privacyAction: string;
    termsAction: string;
  };
  pageTitle: Record<LegalDocumentId, string>;
  pageDescription: Record<LegalDocumentId, string>;
  backToSettings: string;
  localeSwitchLabel: string;
  englishLabel: string;
  indonesianLabel: string;
  loadingLabel: string;
  contentLabel: string;
  editorDescription: string;
  updatedLabel: string;
  neverSaved: string;
  saveEnglish: string;
  saveIndonesian: string;
  saving: string;
  saved: string;
  unsavedNotice: string;
  loadErrorTitle: string;
  loadErrorDescription: string;
  retryAction: string;
  saveErrorUnauthenticated: string;
  saveErrorInactive: string;
  saveErrorPermission: string;
  saveErrorValidation: string;
  saveErrorGeneric: string;
}

export interface LegalUiCopy {
  privacy: LegalDocumentCopy;
  terms: LegalDocumentCopy;
  editor: LegalEditorCopy;
}

const LEGAL_COPY: Record<UiLocale, LegalUiCopy> = {
  en: {
    privacy: {
      id: 'privacy',
      path: '/privacy',
      eyebrow: 'Legal · Privacy',
      titleLead: 'Privacy',
      titleAccent: 'Policy.',
      description:
        'How i-serve (Beyond the Menu) handles account details, learning activity, and temporary voice processing.',
      updatedLabel: 'Last updated',
      tocLabel: 'On this page',
      emptyTitle: 'Privacy details are being prepared.',
      emptyDescription:
        'No Privacy Policy content has been saved yet. Please check back later.',
      relatedLabel: 'Related document',
      relatedTitle: 'Terms of Service',
      relatedHref: '/terms',
      backHomeLabel: 'Back to home',
    },
    terms: {
      id: 'terms',
      path: '/terms',
      eyebrow: 'Legal · Terms',
      titleLead: 'Terms of',
      titleAccent: 'Service.',
      description:
        'Basic rules for accessing and using i-serve (Beyond the Menu) as a Student, Lecturer, or visitor.',
      updatedLabel: 'Last updated',
      tocLabel: 'On this page',
      emptyTitle: 'Terms details are being prepared.',
      emptyDescription:
        'No Terms of Service content has been saved yet. Please check back later.',
      relatedLabel: 'Related document',
      relatedTitle: 'Privacy Policy',
      relatedHref: '/privacy',
      backHomeLabel: 'Back to home',
    },
    editor: {
      card: {
        title: 'Legal documents',
        description:
          'Edit the public Privacy Policy and Terms of Service rich-text content.',
        privacyAction: 'Privacy Policy',
        termsAction: 'Terms of Service',
      },
      pageTitle: {
        privacy: 'Edit Privacy Policy',
        terms: 'Edit Terms of Service',
      },
      pageDescription: {
        privacy:
          'Write the public Privacy Policy in English and Indonesian. Saving updates the live page immediately.',
        terms:
          'Write the public Terms of Service in English and Indonesian. Saving updates the live page immediately.',
      },
      backToSettings: 'Back to settings',
      localeSwitchLabel: 'Content language',
      englishLabel: 'English',
      indonesianLabel: 'Indonesian',
      loadingLabel: 'Loading legal document…',
      contentLabel: 'Document content',
      editorDescription:
        'Formatting and tables are supported. Images are disabled for legal documents.',
      updatedLabel: 'Last updated',
      neverSaved: 'Not saved yet',
      saveEnglish: 'Save English',
      saveIndonesian: 'Save Indonesian',
      saving: 'Saving…',
      saved: 'Saved. The public page now uses this content.',
      unsavedNotice: 'This language has unsaved changes.',
      loadErrorTitle: 'Unable to load the legal document',
      loadErrorDescription:
        'The editor could not load the saved content. Try again.',
      retryAction: 'Try again',
      saveErrorUnauthenticated:
        'Your session is no longer valid. Sign in again.',
      saveErrorInactive: 'This account is inactive.',
      saveErrorPermission: 'Only lecturers can edit legal documents.',
      saveErrorValidation:
        'The content was rejected. Check the rich text content and try again.',
      saveErrorGeneric: 'Unable to save the legal document right now.',
    },
  },
  id: {
    privacy: {
      id: 'privacy',
      path: '/privacy',
      eyebrow: 'Legal · Privasi',
      titleLead: 'Kebijakan',
      titleAccent: 'Privasi.',
      description:
        'Cara i-serve (Beyond the Menu) mengelola data akun, aktivitas belajar, dan pemrosesan audio suara sementara.',
      updatedLabel: 'Terakhir diperbarui',
      tocLabel: 'Di halaman ini',
      emptyTitle: 'Detail privasi sedang disiapkan.',
      emptyDescription:
        'Belum ada konten Kebijakan Privasi yang disimpan. Silakan periksa kembali nanti.',
      relatedLabel: 'Dokumen terkait',
      relatedTitle: 'Ketentuan Layanan',
      relatedHref: '/terms',
      backHomeLabel: 'Kembali ke beranda',
    },
    terms: {
      id: 'terms',
      path: '/terms',
      eyebrow: 'Legal · Ketentuan',
      titleLead: 'Ketentuan',
      titleAccent: 'Layanan.',
      description:
        'Aturan dasar penggunaan i-serve (Beyond the Menu) bagi Mahasiswa, Dosen, maupun pengunjung.',
      updatedLabel: 'Terakhir diperbarui',
      tocLabel: 'Di halaman ini',
      emptyTitle: 'Detail ketentuan sedang disiapkan.',
      emptyDescription:
        'Belum ada konten Ketentuan Layanan yang disimpan. Silakan periksa kembali nanti.',
      relatedLabel: 'Dokumen terkait',
      relatedTitle: 'Kebijakan Privasi',
      relatedHref: '/privacy',
      backHomeLabel: 'Kembali ke beranda',
    },
    editor: {
      card: {
        title: 'Dokumen legal',
        description:
          'Edit konten rich text Kebijakan Privasi dan Ketentuan Layanan publik.',
        privacyAction: 'Kebijakan Privasi',
        termsAction: 'Ketentuan Layanan',
      },
      pageTitle: {
        privacy: 'Edit Kebijakan Privasi',
        terms: 'Edit Ketentuan Layanan',
      },
      pageDescription: {
        privacy:
          'Tulis Kebijakan Privasi publik dalam bahasa Inggris dan Indonesia. Menyimpan langsung memperbarui halaman publik.',
        terms:
          'Tulis Ketentuan Layanan publik dalam bahasa Inggris dan Indonesia. Menyimpan langsung memperbarui halaman publik.',
      },
      backToSettings: 'Kembali ke pengaturan',
      localeSwitchLabel: 'Bahasa konten',
      englishLabel: 'English',
      indonesianLabel: 'Bahasa Indonesia',
      loadingLabel: 'Memuat dokumen legal…',
      contentLabel: 'Konten dokumen',
      editorDescription:
        'Format dan tabel didukung. Gambar dinonaktifkan untuk dokumen legal.',
      updatedLabel: 'Terakhir diperbarui',
      neverSaved: 'Belum pernah disimpan',
      saveEnglish: 'Simpan English',
      saveIndonesian: 'Simpan Bahasa Indonesia',
      saving: 'Menyimpan…',
      saved: 'Tersimpan. Halaman publik kini memakai konten ini.',
      unsavedNotice: 'Bahasa ini memiliki perubahan yang belum disimpan.',
      loadErrorTitle: 'Gagal memuat dokumen legal',
      loadErrorDescription:
        'Editor tidak dapat memuat konten tersimpan. Coba lagi.',
      retryAction: 'Coba lagi',
      saveErrorUnauthenticated:
        'Sesi Anda sudah tidak valid. Silakan masuk kembali.',
      saveErrorInactive: 'Akun ini tidak aktif.',
      saveErrorPermission: 'Hanya dosen yang dapat mengedit dokumen legal.',
      saveErrorValidation:
        'Konten ditolak. Periksa konten rich text lalu coba lagi.',
      saveErrorGeneric: 'Gagal menyimpan dokumen legal saat ini.',
    },
  },
};

export function getLegalCopy(
  locale: UiLocale,
  document: LegalDocumentId,
): LegalDocumentCopy {
  return LEGAL_COPY[locale][document];
}

export function getLegalEditorCopy(locale: UiLocale): LegalEditorCopy {
  return LEGAL_COPY[locale].editor;
}
