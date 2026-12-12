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
    orDivider: string;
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
    checkingTitle: string;
    checkingBody: string;
    validTitle: string;
    validBody: (expiresAt: string) => string;
    lockedNote: string;
    signInTitle: string;
    signInBody: string;
    signedInAs: (email: string) => string;
    mismatchTitle: string;
    mismatchBody: string;
    acceptAction: string;
    acceptingAction: string;
    acceptSuccess: string;
    acceptErrorTitle: string;
    switchAccountAction: string;
    retryAction: string;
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
        'Unavailable — Google sign-in is not enabled yet. Use your email and password.',
      orDivider: 'or',
      passwordResetAction: 'Forgot password?',
      passwordResetUnavailableNote:
        'Online reset is unavailable—contact an administrator if needed.',
      lecturerInviteLabel: 'Lecturer invitation',
      lecturerInviteUnavailableNote:
        'Lecturer accounts are created internally.',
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
        'Self-service password recovery is not enabled yet. No message was sent and no account data changed. Contact the project administrator if you cannot access your account.',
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
        'Accept your Lecturer invitation and open the administration dashboard. Acceptance is locked to the email address that received the invitation.',
      invalidTitle: 'Invitation link invalid',
      invalidBody:
        'The link is missing, malformed, or no longer valid. Ask the Lecturer team for a new invitation.',
      unavailableTitle: 'Invitation cannot be accepted',
      unavailableBody:
        'This invitation is invalid, expired, or already used. No invitation is consumed until you choose to accept a valid one.',
      previewTitle: 'What acceptance requires',
      previewItems: [
        'A valid invitation issued to your Lecturer email address.',
        'A signed-in account whose email matches the invitation exactly.',
        'Acceptance, after which the Lecturer dashboard opens.',
      ],
      gateNote:
        'Opening this page does not consume the invitation or grant Lecturer access on its own.',
      returnToLogin: 'Back to sign in',
      returnHome: 'Back to home',
      checkingTitle: 'Checking invitation',
      checkingBody:
        'Verifying the invitation link. This does not consume the invitation.',
      validTitle: 'Invitation valid',
      validBody: (expiresAt) =>
        `This invitation can be accepted until ${expiresAt}.`,
      lockedNote:
        'Invitation acceptance is locked to the email address that received the invitation. A different signed-in account cannot accept it.',
      signInTitle: 'Sign in with the invited email',
      signInBody:
        'You are not signed in. Sign in with the account whose email matches this invitation, then return to this link to accept it.',
      signedInAs: (email) => `Signed in as ${email}.`,
      mismatchTitle: 'This account does not match the invitation',
      mismatchBody:
        'The signed-in account email must match the invitation. Sign out and sign in with the invited address, then open the invitation link again.',
      acceptAction: 'Accept invitation',
      acceptingAction: 'Accepting...',
      acceptSuccess: 'Invitation accepted. Opening your dashboard...',
      acceptErrorTitle: 'Could not accept invitation',
      switchAccountAction: 'Sign out and use another account',
      retryAction: 'Try again',
    },
    shell: {
      backToLanding: 'Back to home',
      footerNote:
        'Server-verified Student and Lecturer authentication for Beyond the Menu.',
      asideTitle: 'One account, role-based access',
      asideDescription:
        'Use the credentials issued for your account. The server verifies your role before any dashboard loads.',
      asidePoints: [
        'Student registration is open; Lecturer accounts are created by invitation.',
        'Invitation emails are delivered by the configured SMTP relay.',
        'Server-side guards decide which dashboard you can open.',
      ],
      asideFoundationNote:
        'Foundation build: Google sign-in and password-recovery email are not enabled yet.',
    },
  },
  id: {
    common: {
      emailLabel: 'Alamat email',
      emailPlaceholder: 'nama@email.com',
      passwordLabel: 'Kata sandi',
      showPassword: 'Tampilkan kata sandi',
      hidePassword: 'Sembunyikan kata sandi',
      unavailableBadge: 'Belum tersedia',
      unexpectedError:
        'Permintaan belum dapat diproses saat ini. Periksa kembali isian Anda lalu coba lagi.',
      googleAction: 'Lanjutkan dengan Google',
      googleUnavailableNote:
        'Belum tersedia — masuk dengan Google belum diaktifkan. Gunakan email dan kata sandi Anda.',
      orDivider: 'atau',
      passwordResetAction: 'Lupa kata sandi?',
      passwordResetUnavailableNote:
        'Reset daring belum tersedia—hubungi administrator bila perlu.',
      lecturerInviteLabel: 'Undangan dosen',
      lecturerInviteUnavailableNote:
        'Akun Dosen dibuat melalui proses internal.',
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
        'Pemulihan kata sandi mandiri belum diaktifkan. Tidak ada pesan yang dikirim dan data akun tidak berubah. Hubungi administrator proyek jika Anda tidak dapat mengakses akun.',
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
        'Terima undangan Dosen Anda dan buka dasbor administrasi. Penerimaan terikat pada alamat email yang menerima undangan.',
      invalidTitle: 'Tautan undangan tidak valid',
      invalidBody:
        'Tautan tidak ada, rusak, atau sudah tidak berlaku. Minta undangan baru kepada tim Dosen.',
      unavailableTitle: 'Undangan tidak dapat diterima',
      unavailableBody:
        'Undangan ini tidak valid, kedaluwarsa, atau sudah dipakai. Tidak ada undangan yang dipakai sampai Anda memilih menerima undangan yang valid.',
      previewTitle: 'Yang diperlukan untuk menerima',
      previewItems: [
        'Undangan valid yang dikirim ke alamat email Dosen Anda.',
        'Akun yang sudah masuk dengan email yang sama persis dengan undangan.',
        'Penerimaan, setelah itu dasbor Dosen terbuka.',
      ],
      gateNote:
        'Membuka halaman ini tidak memakai undangan dan tidak memberikan akses Dosen dengan sendirinya.',
      returnToLogin: 'Kembali ke halaman masuk',
      returnHome: 'Kembali ke beranda',
      checkingTitle: 'Memeriksa undangan',
      checkingBody:
        'Memverifikasi tautan undangan. Undangan belum dipakai pada tahap ini.',
      validTitle: 'Undangan valid',
      validBody: (expiresAt) =>
        `Undangan ini dapat diterima sampai ${expiresAt}.`,
      lockedNote:
        'Penerimaan undangan terikat pada alamat email yang menerima undangan. Akun lain yang sedang masuk tidak dapat menerimanya.',
      signInTitle: 'Masuk dengan email yang diundang',
      signInBody:
        'Anda belum masuk. Masuk dengan akun yang emailnya cocok dengan undangan ini, lalu buka kembali tautan ini untuk menerimanya.',
      signedInAs: (email) => `Sedang masuk sebagai ${email}.`,
      mismatchTitle: 'Akun ini tidak cocok dengan undangan',
      mismatchBody:
        'Email akun yang sedang masuk harus cocok dengan undangan. Keluar dan masuk dengan alamat yang diundang, lalu buka kembali tautan undangan.',
      acceptAction: 'Terima undangan',
      acceptingAction: 'Menerima...',
      acceptSuccess: 'Undangan diterima. Membuka dasbor Anda...',
      acceptErrorTitle: 'Gagal menerima undangan',
      switchAccountAction: 'Keluar dan gunakan akun lain',
      retryAction: 'Coba lagi',
    },
    shell: {
      backToLanding: 'Kembali ke beranda',
      footerNote:
        'Autentikasi Mahasiswa dan Dosen terverifikasi server untuk Beyond the Menu.',
      asideTitle: 'Satu akun, akses berbasis peran',
      asideDescription:
        'Gunakan kredensial yang diberikan untuk akun Anda. Server memverifikasi peran sebelum dasbor dimuat.',
      asidePoints: [
        'Registrasi Mahasiswa terbuka; akun Dosen dibuat melalui undangan.',
        'Email undangan dikirim melalui relay SMTP yang dikonfigurasi.',
        'Penjaga di server menentukan dasbor yang dapat Anda buka.',
      ],
      asideFoundationNote:
        'Fondasi ini: masuk dengan Google dan email pemulihan kata sandi belum aktif.',
    },
  },
};

export function getAuthCopy(locale: UiLocale): AuthCopy {
  return AUTH_COPY[locale];
}
