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
    otherOptionsTitle: string;
  };
  validation: {
    nameRequired: string;
    nameTooLong: string;
    emailRequired: string;
    emailInvalid: string;
    passwordRequired: string;
    passwordMinLength: string;
    passwordMaxLength: string;
    confirmPasswordRequired: string;
    passwordMismatch: string;
  };
  login: {
    title: string;
    description: string;
    accessBadge: string;
    submitLabel: string;
    submittingLabel: string;
    noAccountPrompt: string;
    registerLinkLabel: string;
    errorBannerTitle: string;
  };
  register: {
    title: string;
    description: string;
    accessBadge: string;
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
  forgot: {
    title: string;
    description: string;
    emailHelper: string;
    submitLabel: string;
    unavailableTitle: string;
    unavailableBody: string;
    alternateTitle: string;
    alternateItems: readonly string[];
    returnToLogin: string;
  };
  reset: {
    title: string;
    description: string;
    missingTitle: string;
    missingBody: string;
    malformedTitle: string;
    malformedBody: string;
    unavailableTitle: string;
    unavailableBody: string;
    passwordLabel: string;
    confirmLabel: string;
    passwordHelper: string;
    submitLabel: string;
    resultTitle: string;
    resultBody: string;
    returnToLogin: string;
    requestNewLink: string;
  };
  invite: {
    title: string;
    description: string;
    invalidTitle: string;
    invalidBody: string;
    unavailableTitle: string;
    unavailableBody: string;
    previewTitle: string;
    previewItems: readonly string[];
    gateNote: string;
    returnToLogin: string;
    returnHome: string;
  };
  shell: {
    backToLanding: string;
    footerNote: string;
    asideTitle: string;
    asideDescription: string;
    asidePoints: readonly string[];
    asideFoundationNote: string;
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
      otherOptionsTitle: 'Other access options',
    },
    validation: {
      nameRequired: 'Enter your full name.',
      nameTooLong: 'Name must be 120 characters or fewer.',
      emailRequired: 'Enter your email address.',
      emailInvalid: 'Enter a valid email address.',
      passwordRequired: 'Enter your password.',
      passwordMinLength: 'Password must be at least 8 characters.',
      passwordMaxLength: 'Password must be 128 characters or fewer.',
      confirmPasswordRequired: 'Confirm your new password.',
      passwordMismatch: 'Passwords do not match.',
    },
    login: {
      title: 'Sign in to i-serve',
      description:
        'Use the email and password for your account. Students open the learning dashboard; Lecturers open administration.',
      accessBadge: 'Student or Lecturer',
      submitLabel: 'Sign in',
      submittingLabel: 'Signing in...',
      noAccountPrompt: 'New Student?',
      registerLinkLabel: 'Create a Student account',
      errorBannerTitle: 'Sign-in failed',
    },
    register: {
      title: 'Create Student account',
      description:
        'Register for Student access to the foundation dashboard. Lecturer accounts are not created here.',
      accessBadge: 'Student account',
      studentOnlyNotice:
        'Public registration creates a Student account only. Lecturer privileges cannot be requested during sign-up.',
      nameLabel: 'Full name',
      namePlaceholder: 'Your full name',
      passwordHelper:
        'Use 8 to 128 characters. Choose a password you do not reuse elsewhere.',
      submitLabel: 'Create Student account',
      submittingLabel: 'Creating account...',
      hasAccountPrompt: 'Already have an account?',
      loginLinkLabel: 'Sign in',
      errorBannerTitle: 'Registration failed',
    },
    forgot: {
      title: 'Recover your password',
      description:
        'Enter your account email to check recovery options. Email delivery is not configured in this foundation, so no message can be sent.',
      emailHelper:
        'Use the email address attached to your Student or Lecturer account.',
      submitLabel: 'Check recovery options',
      unavailableTitle: 'Recovery email not available',
      unavailableBody:
        'This foundation build has no email transport. No message was sent, no reset link was created and no account data changed. Contact the project administrator if you cannot access your account.',
      alternateTitle: 'What you can do now',
      alternateItems: [
        'Sign in with your existing password if you still have it.',
        'Ask the project administrator for help when account support is enabled.',
      ],
      returnToLogin: 'Back to sign in',
    },
    reset: {
      title: 'Choose a new password',
      description:
        'This page previews the reset form and validates your input. It does not verify tokens or change any password.',
      missingTitle: 'Reset link missing',
      missingBody:
        'This page received no reset token. Open the link from a recovery email once recovery delivery is available.',
      malformedTitle: 'Reset link not recognized',
      malformedBody:
        'The token in this link has an unexpected format. Request a new link when recovery delivery is available.',
      unavailableTitle: 'Password reset is unavailable',
      unavailableBody:
        'Recovery tokens cannot be verified or consumed in this foundation build. No password was changed and no request was sent.',
      passwordLabel: 'New password',
      confirmLabel: 'Confirm new password',
      passwordHelper: 'Use 8 to 128 characters.',
      submitLabel: 'Check reset request',
      resultTitle: 'No password was changed',
      resultBody:
        'Your input is valid, but reset remains disabled until recovery is enabled. Sign in with your existing password or contact the administrator.',
      returnToLogin: 'Back to sign in',
      requestNewLink: 'Request a new link',
    },
    invite: {
      title: 'Lecturer invitation',
      description:
        'This page will accept a Lecturer invitation once invitation support is enabled. It never grants a role on its own.',
      invalidTitle: 'Invitation link invalid',
      invalidBody:
        'The link is missing or malformed, so no invitation can be shown. Invitation acceptance is not enabled in this foundation.',
      unavailableTitle: 'Invitation acceptance unavailable',
      unavailableBody:
        'This invitation cannot be verified in the foundation build. It may be invalid or expired, and no invitation is consumed and no role is granted here.',
      previewTitle: 'What acceptance will require',
      previewItems: [
        'A valid invitation issued to your Lecturer email address.',
        'Confirmation of your name and account details.',
        'A first sign-in, after which the Lecturer dashboard opens.',
      ],
      gateNote:
        'Visiting this page creates no account and grants no Lecturer access.',
      returnToLogin: 'Back to sign in',
      returnHome: 'Back to home',
    },
    shell: {
      backToLanding: 'Back to home',
      footerNote:
        'Server-verified Student and Lecturer authentication for Beyond the Menu.',
      asideTitle: 'One account, role-based access',
      asideDescription:
        'Use the credentials issued for your account. The server verifies your role before any dashboard loads.',
      asidePoints: [
        'Student registration is open; Lecturer accounts are provisioned internally.',
        'Switch between English and Indonesian without losing this page.',
        'Server-side guards decide which dashboard you can open.',
      ],
      asideFoundationNote:
        'Foundation build: speaking activities, email delivery, OAuth and invitation acceptance are not connected yet.',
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
      otherOptionsTitle: 'Opsi akses lainnya',
    },
    validation: {
      nameRequired: 'Masukkan nama lengkap Anda.',
      nameTooLong: 'Nama maksimal 120 karakter.',
      emailRequired: 'Masukkan alamat email Anda.',
      emailInvalid: 'Masukkan alamat email yang valid.',
      passwordRequired: 'Masukkan kata sandi Anda.',
      passwordMinLength: 'Kata sandi minimal 8 karakter.',
      passwordMaxLength: 'Kata sandi maksimal 128 karakter.',
      confirmPasswordRequired: 'Konfirmasi kata sandi baru Anda.',
      passwordMismatch: 'Kata sandi tidak cocok.',
    },
    login: {
      title: 'Masuk ke i-serve',
      description:
        'Gunakan email dan kata sandi akun Anda. Mahasiswa membuka dasbor pembelajaran; Dosen membuka administrasi.',
      accessBadge: 'Mahasiswa atau Dosen',
      submitLabel: 'Masuk',
      submittingLabel: 'Sedang masuk...',
      noAccountPrompt: 'Mahasiswa baru?',
      registerLinkLabel: 'Buat akun Mahasiswa',
      errorBannerTitle: 'Gagal masuk',
    },
    register: {
      title: 'Buat akun Mahasiswa',
      description:
        'Daftar untuk mengakses dasbor fondasi sebagai Mahasiswa. Akun Dosen tidak dibuat melalui halaman ini.',
      accessBadge: 'Akun Mahasiswa',
      studentOnlyNotice:
        'Registrasi publik hanya membuat akun Mahasiswa. Hak akses Dosen tidak dapat dipilih melalui pendaftaran ini.',
      nameLabel: 'Nama lengkap',
      namePlaceholder: 'Nama lengkap Anda',
      passwordHelper:
        'Gunakan 8 hingga 128 karakter. Pilih kata sandi yang tidak Anda pakai di layanan lain.',
      submitLabel: 'Buat akun Mahasiswa',
      submittingLabel: 'Membuat akun...',
      hasAccountPrompt: 'Sudah memiliki akun?',
      loginLinkLabel: 'Masuk',
      errorBannerTitle: 'Registrasi gagal',
    },
    forgot: {
      title: 'Pulihkan kata sandi',
      description:
        'Masukkan email akun Anda untuk memeriksa opsi pemulihan. Pengiriman email belum dikonfigurasi pada fondasi ini, sehingga tidak ada pesan yang dapat dikirim.',
      emailHelper:
        'Gunakan alamat email yang terhubung ke akun Mahasiswa atau Dosen Anda.',
      submitLabel: 'Periksa opsi pemulihan',
      unavailableTitle: 'Email pemulihan belum tersedia',
      unavailableBody:
        'Fondasi ini belum memiliki transport email. Tidak ada pesan yang dikirim, tautan reset tidak dibuat, dan data akun tidak berubah. Hubungi administrator proyek jika Anda tidak dapat mengakses akun.',
      alternateTitle: 'Yang dapat Anda lakukan sekarang',
      alternateItems: [
        'Masuk dengan kata sandi yang ada jika Anda masih memilikinya.',
        'Minta bantuan administrator proyek saat dukungan akun diaktifkan.',
      ],
      returnToLogin: 'Kembali ke halaman masuk',
    },
    reset: {
      title: 'Pilih kata sandi baru',
      description:
        'Halaman ini menampilkan pratinjau formulir reset dan memvalidasi isian. Halaman tidak memverifikasi token atau mengubah kata sandi.',
      missingTitle: 'Tautan reset tidak ada',
      missingBody:
        'Halaman ini tidak menerima token reset. Buka tautan dari email pemulihan setelah pengiriman pemulihan tersedia.',
      malformedTitle: 'Tautan reset tidak dikenali',
      malformedBody:
        'Token pada tautan ini berformat tidak wajar. Minta tautan baru saat pengiriman pemulihan tersedia.',
      unavailableTitle: 'Reset kata sandi belum tersedia',
      unavailableBody:
        'Token pemulihan tidak dapat diverifikasi atau dipakai pada fondasi ini. Tidak ada kata sandi yang diubah dan tidak ada permintaan yang dikirim.',
      passwordLabel: 'Kata sandi baru',
      confirmLabel: 'Konfirmasi kata sandi baru',
      passwordHelper: 'Gunakan 8 hingga 128 karakter.',
      submitLabel: 'Periksa permintaan reset',
      resultTitle: 'Tidak ada kata sandi yang diubah',
      resultBody:
        'Isian Anda valid, tetapi reset tetap dinonaktifkan sampai pemulihan diaktifkan. Masuk dengan kata sandi yang ada atau hubungi administrator.',
      returnToLogin: 'Kembali ke halaman masuk',
      requestNewLink: 'Minta tautan baru',
    },
    invite: {
      title: 'Undangan Dosen',
      description:
        'Halaman ini akan menerima undangan Dosen setelah dukungan undangan diaktifkan. Halaman tidak pernah memberi peran dengan sendirinya.',
      invalidTitle: 'Tautan undangan tidak valid',
      invalidBody:
        'Tautan tidak ada atau rusak, sehingga undangan tidak dapat ditampilkan. Penerimaan undangan belum diaktifkan pada fondasi ini.',
      unavailableTitle: 'Penerimaan undangan belum tersedia',
      unavailableBody:
        'Undangan ini tidak dapat diverifikasi pada fondasi ini. Undangan mungkin tidak valid atau kedaluwarsa; tidak ada undangan yang dipakai dan tidak ada peran yang diberikan di sini.',
      previewTitle: 'Yang diperlukan untuk menerima',
      previewItems: [
        'Undangan valid yang dikirim ke alamat email Dosen Anda.',
        'Konfirmasi nama dan detail akun Anda.',
        'Masuk pertama, setelah itu dasbor Dosen terbuka.',
      ],
      gateNote:
        'Membuka halaman ini tidak membuat akun dan tidak memberikan akses Dosen.',
      returnToLogin: 'Kembali ke halaman masuk',
      returnHome: 'Kembali ke beranda',
    },
    shell: {
      backToLanding: 'Kembali ke beranda',
      footerNote:
        'Autentikasi Mahasiswa dan Dosen terverifikasi server untuk Beyond the Menu.',
      asideTitle: 'Satu akun, akses berbasis peran',
      asideDescription:
        'Gunakan kredensial yang diberikan untuk akun Anda. Server memverifikasi peran sebelum dasbor dimuat.',
      asidePoints: [
        'Registrasi Mahasiswa terbuka; akun Dosen dibuat melalui proses internal.',
        'Ganti bahasa Inggris dan Indonesia tanpa kehilangan halaman ini.',
        'Penjaga di server menentukan dasbor yang dapat Anda buka.',
      ],
      asideFoundationNote:
        'Fondasi ini: aktivitas berbicara, pengiriman email, OAuth, dan penerimaan undangan belum terhubung.',
    },
  },
};

export function getAuthCopy(locale: UiLocale): AuthCopy {
  return AUTH_COPY[locale];
}
