import type { UiLocale } from '@/lib/ui/types';

export interface AuthCopy {
  common: {
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    showPassword: string;
    hidePassword: string;
    unavailableBadge: string;
    unexpectedError: string;
    googleAction: string;
    googleUnavailableNote: string;
    passwordResetAction: string;
    passwordResetUnavailableNote: string;
    lecturerInviteLabel: string;
    lecturerInviteUnavailableNote: string;
    unavailableSectionTitle: string;
  };
  validation: {
    nameRequired: string;
    nameTooLong: string;
    emailRequired: string;
    emailInvalid: string;
    passwordRequired: string;
    passwordMinLength: string;
    passwordMaxLength: string;
  };
  login: {
    title: string;
    description: string;
    submitLabel: string;
    submittingLabel: string;
    noAccountPrompt: string;
    registerLinkLabel: string;
    errorBannerTitle: string;
  };
  register: {
    title: string;
    description: string;
    studentOnlyNotice: string;
    nameLabel: string;
    namePlaceholder: string;
    passwordHelper: string;
    submitLabel: string;
    submittingLabel: string;
    hasAccountPrompt: string;
    loginLinkLabel: string;
    errorBannerTitle: string;
  };
  shell: {
    backToLanding: string;
    footerNote: string;
  };
}

const AUTH_COPY: Record<UiLocale, AuthCopy> = {
  en: {
    common: {
      emailLabel: 'Email address',
      emailPlaceholder: 'you@example.com',
      passwordLabel: 'Password',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
      unavailableBadge: 'Unavailable',
      unexpectedError:
        'Unable to complete this request right now. Please check your details and try again.',
      googleAction: 'Continue with Google',
      googleUnavailableNote:
        'Google sign-in is disabled until OAuth credentials and account-linking rules are configured.',
      passwordResetAction: 'Forgot password',
      passwordResetUnavailableNote:
        'Password recovery is unavailable because email delivery is not configured in this foundation build. No reset email can be sent.',
      lecturerInviteLabel: 'Lecturer invitation',
      lecturerInviteUnavailableNote:
        'Lecturer invitation acceptance is unavailable here. Initial Lecturer accounts are provisioned internally.',
      unavailableSectionTitle: 'Unavailable sign-in and recovery options',
    },
    validation: {
      nameRequired: 'Enter your full name.',
      nameTooLong: 'Name must be 120 characters or fewer.',
      emailRequired: 'Enter your email address.',
      emailInvalid: 'Enter a valid email address.',
      passwordRequired: 'Enter your password.',
      passwordMinLength: 'Password must be at least 8 characters.',
      passwordMaxLength: 'Password must be 128 characters or fewer.',
    },
    login: {
      title: 'Sign in to i-serve',
      description:
        'Sign in with your Student or Lecturer email and password to continue.',
      submitLabel: 'Sign in',
      submittingLabel: 'Signing in...',
      noAccountPrompt: 'New Student?',
      registerLinkLabel: 'Create a Student account',
      errorBannerTitle: 'Sign-in failed',
    },
    register: {
      title: 'Create Student account',
      description:
        'Register for Student access to the foundation dashboard. Speaking activities are not available yet.',
      studentOnlyNotice:
        'Public registration creates a Student account only. Lecturer privileges cannot be requested during sign-up.',
      nameLabel: 'Full name',
      namePlaceholder: 'Your full name',
      passwordHelper: 'Use between 8 and 128 characters.',
      submitLabel: 'Create Student account',
      submittingLabel: 'Creating account...',
      hasAccountPrompt: 'Already have an account?',
      loginLinkLabel: 'Sign in',
      errorBannerTitle: 'Registration failed',
    },
    shell: {
      backToLanding: 'Back to home',
      footerNote:
        'Server-verified Student and Lecturer authentication for Beyond the Menu.',
    },
  },
  id: {
    common: {
      emailLabel: 'Alamat email',
      emailPlaceholder: 'email@contoh.com',
      passwordLabel: 'Kata sandi',
      showPassword: 'Tampilkan kata sandi',
      hidePassword: 'Sembunyikan kata sandi',
      unavailableBadge: 'Tidak tersedia',
      unexpectedError:
        'Permintaan belum dapat diproses saat ini. Periksa kembali isian Anda lalu coba lagi.',
      googleAction: 'Lanjutkan dengan Google',
      googleUnavailableNote:
        'Masuk dengan Google dinonaktifkan hingga kredensial OAuth dan aturan penautan akun dikonfigurasi.',
      passwordResetAction: 'Lupa kata sandi',
      passwordResetUnavailableNote:
        'Pemulihan kata sandi belum tersedia karena pengiriman email belum dikonfigurasi pada fondasi ini. Tidak ada email reset yang dikirim.',
      lecturerInviteLabel: 'Undangan dosen',
      lecturerInviteUnavailableNote:
        'Penerimaan undangan Dosen belum tersedia di halaman ini. Akun Dosen awal dibuat melalui proses internal.',
      unavailableSectionTitle: 'Opsi masuk dan pemulihan yang belum tersedia',
    },
    validation: {
      nameRequired: 'Masukkan nama lengkap Anda.',
      nameTooLong: 'Nama maksimal 120 karakter.',
      emailRequired: 'Masukkan alamat email Anda.',
      emailInvalid: 'Masukkan alamat email yang valid.',
      passwordRequired: 'Masukkan kata sandi Anda.',
      passwordMinLength: 'Kata sandi minimal 8 karakter.',
      passwordMaxLength: 'Kata sandi maksimal 128 karakter.',
    },
    login: {
      title: 'Masuk ke i-serve',
      description:
        'Masuk menggunakan email dan kata sandi Mahasiswa atau Dosen Anda.',
      submitLabel: 'Masuk',
      submittingLabel: 'Sedang masuk...',
      noAccountPrompt: 'Mahasiswa baru?',
      registerLinkLabel: 'Buat akun Mahasiswa',
      errorBannerTitle: 'Gagal masuk',
    },
    register: {
      title: 'Buat akun Mahasiswa',
      description:
        'Daftar untuk mengakses dasbor fondasi sebagai Mahasiswa. Aktivitas berbicara belum tersedia.',
      studentOnlyNotice:
        'Registrasi publik hanya membuat akun Mahasiswa. Hak akses Dosen tidak dapat dipilih melalui pendaftaran ini.',
      nameLabel: 'Nama lengkap',
      namePlaceholder: 'Nama lengkap Anda',
      passwordHelper: 'Gunakan 8 hingga 128 karakter.',
      submitLabel: 'Buat akun Mahasiswa',
      submittingLabel: 'Membuat akun...',
      hasAccountPrompt: 'Sudah memiliki akun?',
      loginLinkLabel: 'Masuk',
      errorBannerTitle: 'Registrasi gagal',
    },
    shell: {
      backToLanding: 'Kembali ke beranda',
      footerNote:
        'Autentikasi Mahasiswa dan Dosen terverifikasi server untuk Beyond the Menu.',
    },
  },
};

export function getAuthCopy(locale: UiLocale): AuthCopy {
  return AUTH_COPY[locale];
}
