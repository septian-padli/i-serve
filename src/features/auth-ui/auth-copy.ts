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
    cooldownTitle: string;
    cooldownBody: string;
    tooManyRequests: string;
    googleAction: string;
    googleUnavailableNote: string;
    orDivider: string;
    passwordResetAction: string;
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
  oauth: {
    title: string;
    startFailed: string;
    accountNotLinked: string;
    accountNotLinkedAction: string;
    guidedLinkTitle: string;
    guidedLinkBody: string;
    emailNotVerified: string;
    accessDenied: string;
    invalidRequest: string;
    profileUnavailable: string;
    signupDisabled: string;
    linkedToDifferentUser: string;
    emailMismatch: string;
    missingCode: string;
    generic: string;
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
    tooManyAttempts: (minutes: number) => string;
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
    consentNotice: string;
    privacyLinkLabel: string;
    hasAccountPrompt: string;
    loginLinkLabel: string;
    errorBannerTitle: string;
  };
  checkEmail: {
    badge: string;
    title: string;
    description: string;
    nextStepsTitle: string;
    nextSteps: readonly string[];
    expiryNote: string;
    wrongEmailNote: string;
    signInAction: string;
    serviceUnavailable: string;
  };
  resend: {
    emailLabel: string;
    emailPlaceholder: string;
    action: string;
    sending: string;
    genericSuccess: string;
    cooldown: string;
    failure: string;
    serviceUnavailable: string;
  };
  verifyEmail: {
    tokenTitle: string;
    tokenBody: string;
    confirmAction: string;
    confirmNote: string;
    missingTitle: string;
    missingBody: string;
    malformedTitle: string;
    malformedBody: string;
    errorTitle: string;
    errorBody: string;
    errorInvalid: string;
    errorExpired: string;
    errorUserMissing: string;
    errorInvalidUser: string;
    successTitle: string;
    successBody: string;
    signInAction: string;
    requestNewLinkNote: string;
  };
  verificationRequired: {
    badge: string;
    title: string;
    description: string;
    resendHint: string;
    signOutAction: string;
    signOutFailure: string;
  };
  forgot: {
    title: string;
    description: string;
    emailHelper: string;
    submitLabel: string;
    submittingLabel: string;
    successTitle: string;
    successBody: string;
    errorTitle: string;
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
    invalidTitle: string;
    invalidBody: string;
    passwordLabel: string;
    confirmLabel: string;
    passwordHelper: string;
    submitLabel: string;
    submittingLabel: string;
    successTitle: string;
    successBody: string;
    errorTitle: string;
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
    errorTitle: string;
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
    signInAction: string;
    invitedEmail: (email: string) => string;
    signedInAs: (email: string) => string;
    mismatchTitle: string;
    mismatchBody: string;
    acceptAction: string;
    acceptingAction: string;
    acceptSuccess: string;
    createSuccessTitle: string;
    createSuccess: string;
    acceptErrorTitle: string;
    switchAccountAction: string;
    retryAction: string;
  };
  inviteRegistration: {
    title: string;
    description: string;
    lockedEmailLabel: string;
    lockedEmailNote: string;
    nameLabel: string;
    namePlaceholder: string;
    passwordHelper: string;
    confirmLabel: string;
    submitLabel: string;
    submittingLabel: string;
    expiryLine: (expiresAt: string) => string;
    lecturerAccessNote: string;
    errorTitle: string;
    genericError: string;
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
      cooldownTitle: 'Please wait before trying again',
      cooldownBody:
        'A reset link was requested for this email recently. Wait a minute before requesting another one.',
      tooManyRequests: 'Too many requests. Wait a moment, then try again.',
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
    oauth: {
      title: 'Google sign-in did not finish',
      startFailed:
        'Google sign-in could not start. Try again, or use your email and password.',
      accountNotLinked:
        'This email already has an i-serve account, but Google is not connected to it yet. Sign in with the password you already use, then connect Google in Settings. If you no longer have the password, use Forgot password. Google sign-in never links to an existing account on its own.',
      accountNotLinkedAction: 'Sign in to connect Google',
      guidedLinkTitle: 'Connect Google to this account',
      guidedLinkBody:
        'Sign in with the password for this account. After that, Google opens so you can confirm the connection. Google never links to an existing account on its own.',
      emailNotVerified:
        'Google signed you in, but this email address is not verified for your account yet. Open the verification email we sent, then sign in again.',
      accessDenied:
        'Google sign-in was cancelled. Nothing changed. You can try again or use your email and password.',
      invalidRequest:
        'The Google sign-in request expired or could not be verified. Start again from this page.',
      profileUnavailable:
        'Google did not share enough profile information to sign you in. Try again, or use your email and password.',
      signupDisabled:
        'New accounts cannot be created with Google right now. Create a Student account with your email and password instead.',
      linkedToDifferentUser:
        'This Google address is already connected to a different account. Sign in with the account that used it first.',
      emailMismatch:
        'The Google address does not match the account being connected. Use the same email address for both.',
      missingCode:
        'Google sign-in returned without completing. Start again from this page.',
      generic:
        'Google sign-in did not complete. Try again, or use your email and password.',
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
      tooManyAttempts: (minutes) =>
        `Too many failed attempts for this email. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, or choose “Forgot password?” to reset your password.`,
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
      consentNotice:
        'By creating an account, you agree that your voice and practice results are processed as described in the',
      privacyLinkLabel: 'Privacy Policy',
      hasAccountPrompt: 'Already have an account?',
      loginLinkLabel: 'Sign in',
      errorBannerTitle: 'Registration failed',
    },
    checkEmail: {
      badge: 'Check your inbox',
      title: 'Check your email.',
      description:
        'Your Student account was created. We sent a verification link to the address you registered with.',
      nextStepsTitle: 'What happens next',
      nextSteps: [
        'Open the message from i-serve and select the verification link.',
        'Review the address on the confirmation page, then confirm.',
        'Sign in after your email is verified. Until then, protected pages stay closed.',
      ],
      expiryNote:
        'The link expires in 24 hours. You can request a new one from this page.',
      wrongEmailNote:
        'Used the wrong address? Sign in and update your account once email changes are enabled, or contact the project administrator.',
      signInAction: 'Go to sign in',
      serviceUnavailable:
        'The email service is temporarily unavailable. Please try again later.',
    },
    resend: {
      emailLabel: 'Account email',
      emailPlaceholder: 'you@example.com',
      action: 'Send a new verification link',
      sending: 'Sending...',
      genericSuccess: 'If this address needs verification, we sent a new link.',
      cooldown:
        'A link was requested recently. Wait a minute before requesting another.',
      failure: 'The request could not be completed. Try again in a moment.',
      serviceUnavailable:
        'The email service is temporarily unavailable. Please try again later.',
    },
    verifyEmail: {
      tokenTitle: 'Confirm your email address.',
      tokenBody:
        'Select the button below to verify this address for your i-serve account. Opening or previewing this page does not verify anything.',
      confirmAction: 'Verify email address',
      confirmNote:
        'This confirms ownership of the address. It does not change your role, account status or access level.',
      missingTitle: 'Verification link missing',
      missingBody:
        'This page received no verification token. Use the button below in an email from i-serve, or request a new link.',
      malformedTitle: 'Verification link not recognized',
      malformedBody:
        'The token in this link has an unexpected format. No verification was attempted. Request a new link below.',
      errorTitle: 'This verification link did not work',
      errorBody:
        'The link may have expired or already been used. Request a new link and confirm the newest message.',
      errorInvalid: 'The verification link is invalid.',
      errorExpired: 'The verification link has expired.',
      errorUserMissing: 'No account matches this verification link.',
      errorInvalidUser:
        'This verification link cannot be used for the account.',
      successTitle: 'Email verified.',
      successBody:
        'Your address is confirmed. Sign in to open your i-serve workspace.',
      signInAction: 'Sign in',
      requestNewLinkNote: 'Request a new link if this one is no longer valid.',
    },
    verificationRequired: {
      badge: 'Email verification required',
      title: 'Verify your email first.',
      description:
        'Your account exists, but the email address is not verified yet. Open the verification link we sent, or request a new one below. Protected pages stay closed until then.',
      resendHint:
        'Verification keeps your account secure without changing your role or status.',
      signOutAction: 'Sign out',
      signOutFailure:
        'Sign out did not complete. Try again before leaving this device.',
    },
    forgot: {
      title: 'Forgot your password?',
      description:
        'Enter the email address for your Student or Lecturer account. If it matches an account, we will send a reset link.',
      emailHelper:
        'Use the email address attached to your Student or Lecturer account.',
      submitLabel: 'Send reset link',
      submittingLabel: 'Sending reset link...',
      successTitle: 'Check your inbox',
      successBody:
        'If an account exists for this email, we sent a reset link. Check your inbox and spam folder.',
      errorTitle: 'Could not send reset link',
      alternateTitle: 'What you can do now',
      alternateItems: [
        'Sign in with your current password if you still remember it.',
        'Contact your administrator if you can no longer access your email.',
      ],
      returnToLogin: 'Back to sign in',
    },
    reset: {
      title: 'Choose a new password',
      description:
        'Enter a new password for your account. This link works once and expires 30 minutes after it was sent.',
      missingTitle: 'Reset link missing',
      missingBody:
        'This page received no reset token. Open the link from your reset email, or request a new one.',
      malformedTitle: 'Reset link not recognized',
      malformedBody:
        'The token in this link has an unexpected format. Request a new link to continue.',
      invalidTitle: 'Reset link is invalid or expired',
      invalidBody:
        'This reset link can no longer be used. Request a new link and try again.',
      passwordLabel: 'New password',
      confirmLabel: 'Confirm new password',
      passwordHelper: 'Use 8 to 128 characters.',
      submitLabel: 'Reset password',
      submittingLabel: 'Resetting password...',
      successTitle: 'Password reset',
      successBody:
        'Your password has been reset. Sign in with your new password.',
      errorTitle: 'Could not reset password',
      returnToLogin: 'Back to sign in',
      requestNewLink: 'Request a new link',
    },
    invite: {
      title: 'Lecturer invitation',
      description:
        'Create your Lecturer account from this invitation, or sign in with the invited email address and accept it. Access is locked to the email that received the invitation.',
      invalidTitle: 'Invitation link invalid',
      invalidBody:
        'The link is missing, malformed, or no longer valid. Ask the Lecturer team for a new invitation.',
      unavailableTitle: 'Invitation unavailable',
      unavailableBody:
        'This invitation is unavailable, expired, or already used. No invitation is consumed until you create the account or choose to accept a valid one.',
      errorTitle: 'Could not check the invitation',
      previewTitle: 'How Lecturer onboarding works',
      previewItems: [
        'Open a valid invitation link sent to your Lecturer email address.',
        'New to i-serve? Create a Lecturer account directly with a name and password.',
        'Already have an eligible account? Sign in with the invited email and accept the invitation.',
        'After the account is created or the invitation is accepted, the administration dashboard opens.',
      ],
      gateNote:
        'Opening or previewing this link does not consume the invitation or grant Lecturer access on its own.',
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
        'Sign in using the invited email address. Your invitation stays linked to this browser for a short time, so you can accept it here after signing in without reopening the email link.',
      signInAction: 'Sign in to continue',
      invitedEmail: (email) => `Invited email: ${email}`,
      signedInAs: (email) => `Signed in as ${email}.`,
      mismatchTitle: 'This account does not match the invitation',
      mismatchBody:
        'The signed-in account does not match the email on this invitation. Sign out and sign in with the invited address, then reopen the invitation. Acceptance is not available for the current account.',
      acceptAction: 'Accept invitation',
      acceptingAction: 'Accepting...',
      acceptSuccess: 'Invitation accepted. Opening your dashboard...',
      createSuccessTitle: 'Lecturer account created',
      createSuccess:
        'Your Lecturer account is ready. Opening the administration dashboard...',
      acceptErrorTitle: 'Could not accept invitation',
      switchAccountAction: 'Sign out and use another account',
      retryAction: 'Try again',
    },
    inviteRegistration: {
      title: 'Create Lecturer account',
      description:
        'Set your name and password to create the Lecturer account for this invitation. The invited email is fixed and cannot be changed here.',
      lockedEmailLabel: 'Invited email',
      lockedEmailNote:
        'This email received the invitation and is locked. You cannot edit it.',
      nameLabel: 'Full name',
      namePlaceholder: 'Your full name',
      passwordHelper:
        'Use 8 to 128 characters. Choose a password you do not reuse elsewhere.',
      confirmLabel: 'Confirm password',
      submitLabel: 'Create Lecturer Account',
      submittingLabel: 'Creating Lecturer account...',
      expiryLine: (expiresAt) => `This invitation is valid until ${expiresAt}.`,
      lecturerAccessNote:
        'This creates a Lecturer account with access to the administration dashboard.',
      errorTitle: 'Could not create Lecturer account',
      genericError:
        'Unable to create the account right now. Please check your details and try again.',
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
        'Foundation build: Google sign-in is not enabled yet; password recovery is available by email.',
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
      cooldownTitle: 'Tunggu sebentar sebelum mencoba lagi',
      cooldownBody:
        'Tautan reset baru saja diminta untuk email ini. Tunggu satu menit sebelum meminta tautan lain.',
      tooManyRequests:
        'Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.',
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
    oauth: {
      title: 'Masuk dengan Google belum selesai',
      startFailed:
        'Masuk dengan Google belum dapat dimulai. Coba lagi, atau gunakan email dan kata sandi Anda.',
      accountNotLinked:
        'Email ini sudah memiliki akun i-serve, tetapi Google belum terhubung ke akun tersebut. Masuk dengan kata sandi yang sudah Anda gunakan, lalu hubungkan Google di Pengaturan. Jika kata sandi sudah tidak diingat, gunakan Lupa kata sandi. Masuk dengan Google tidak pernah menautkan akun lama secara otomatis.',
      accountNotLinkedAction: 'Masuk untuk menautkan Google',
      guidedLinkTitle: 'Tautkan Google ke akun ini',
      guidedLinkBody:
        'Masuk dengan kata sandi akun ini. Setelah itu Google terbuka agar Anda dapat mengonfirmasi tautan. Google tidak pernah menautkan akun lama secara otomatis.',
      emailNotVerified:
        'Anda sudah masuk dengan Google, tetapi alamat email ini belum terverifikasi untuk akun Anda. Buka email verifikasi yang kami kirim, lalu masuk kembali.',
      accessDenied:
        'Masuk dengan Google dibatalkan. Tidak ada yang berubah. Anda dapat mencoba lagi atau memakai email dan kata sandi.',
      invalidRequest:
        'Permintaan masuk dengan Google sudah kedaluwarsa atau tidak dapat diverifikasi. Mulai lagi dari halaman ini.',
      profileUnavailable:
        'Google tidak membagikan informasi profil yang cukup untuk masuk. Coba lagi, atau gunakan email dan kata sandi Anda.',
      signupDisabled:
        'Akun baru belum dapat dibuat dengan Google saat ini. Buat akun Mahasiswa dengan email dan kata sandi Anda.',
      linkedToDifferentUser:
        'Alamat Google ini sudah terhubung ke akun lain. Masuk dengan akun yang memakainya lebih dulu.',
      emailMismatch:
        'Alamat Google tidak cocok dengan akun yang sedang dihubungkan. Gunakan alamat email yang sama untuk keduanya.',
      missingCode:
        'Masuk dengan Google kembali tanpa selesai. Mulai lagi dari halaman ini.',
      generic:
        'Masuk dengan Google belum selesai. Coba lagi, atau gunakan email dan kata sandi Anda.',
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
      tooManyAttempts: (minutes) =>
        `Terlalu banyak percobaan gagal untuk email ini. Coba lagi dalam ${minutes} menit, atau pilih “Lupa kata sandi?” untuk mengatur ulang kata sandi.`,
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
      consentNotice:
        'Dengan membuat akun, Anda setuju suara dan hasil latihan Anda diproses sesuai',
      privacyLinkLabel: 'Kebijakan Privasi',
      hasAccountPrompt: 'Sudah memiliki akun?',
      loginLinkLabel: 'Masuk',
      errorBannerTitle: 'Registrasi gagal',
    },
    checkEmail: {
      badge: 'Periksa kotak masuk',
      title: 'Periksa email Anda.',
      description:
        'Akun Mahasiswa Anda sudah dibuat. Kami mengirim tautan verifikasi ke alamat yang Anda daftarkan.',
      nextStepsTitle: 'Langkah berikutnya',
      nextSteps: [
        'Buka pesan dari i-serve dan pilih tautan verifikasi.',
        'Periksa alamat pada halaman konfirmasi, lalu konfirmasikan.',
        'Masuk setelah email Anda terverifikasi. Sebelum itu, halaman terlindungi tetap tertutup.',
      ],
      expiryNote:
        'Tautan berlaku 24 jam. Anda dapat meminta tautan baru dari halaman ini.',
      wrongEmailNote:
        'Salah alamat? Masuk lalu perbarui akun Anda setelah perubahan email diaktifkan, atau hubungi administrator proyek.',
      signInAction: 'Ke halaman masuk',
      serviceUnavailable:
        'Layanan email sedang tidak tersedia. Silakan coba kembali beberapa saat lagi.',
    },
    resend: {
      emailLabel: 'Email akun',
      emailPlaceholder: 'anda@contoh.com',
      action: 'Kirim tautan verifikasi baru',
      sending: 'Mengirim...',
      genericSuccess:
        'Jika alamat ini memerlukan verifikasi, kami sudah mengirim tautan baru.',
      cooldown:
        'Tautan baru saja diminta. Tunggu satu menit sebelum meminta lagi.',
      failure: 'Permintaan belum dapat diselesaikan. Coba lagi sebentar lagi.',
      serviceUnavailable:
        'Layanan email sedang tidak tersedia. Silakan coba kembali beberapa saat lagi.',
    },
    verifyEmail: {
      tokenTitle: 'Konfirmasi alamat email Anda.',
      tokenBody:
        'Pilih tombol di bawah untuk memverifikasi alamat ini pada akun i-serve Anda. Membuka atau melihat halaman ini tidak memverifikasi apa pun.',
      confirmAction: 'Verifikasi alamat email',
      confirmNote:
        'Ini mengonfirmasi kepemilikan alamat. Peran, status akun, dan tingkat akses Anda tidak berubah.',
      missingTitle: 'Tautan verifikasi tidak ada',
      missingBody:
        'Halaman ini tidak menerima token verifikasi. Gunakan tombol pada email dari i-serve, atau minta tautan baru.',
      malformedTitle: 'Tautan verifikasi tidak dikenali',
      malformedBody:
        'Token pada tautan ini formatnya tidak sesuai. Tidak ada verifikasi yang dicoba. Minta tautan baru di bawah.',
      errorTitle: 'Tautan verifikasi ini tidak berhasil',
      errorBody:
        'Tautan mungkin sudah kedaluwarsa atau sudah dipakai. Minta tautan baru lalu konfirmasikan pesan terbaru.',
      errorInvalid: 'Tautan verifikasi tidak valid.',
      errorExpired: 'Tautan verifikasi sudah kedaluwarsa.',
      errorUserMissing:
        'Tidak ada akun yang cocok dengan tautan verifikasi ini.',
      errorInvalidUser:
        'Tautan verifikasi ini tidak dapat dipakai untuk akun tersebut.',
      successTitle: 'Email terverifikasi.',
      successBody:
        'Alamat Anda sudah dikonfirmasi. Masuk untuk membuka ruang kerja i-serve.',
      signInAction: 'Masuk',
      requestNewLinkNote:
        'Minta tautan baru jika tautan ini sudah tidak berlaku.',
    },
    verificationRequired: {
      badge: 'Verifikasi email diperlukan',
      title: 'Verifikasi email Anda dulu.',
      description:
        'Akun Anda ada, tetapi alamat email belum terverifikasi. Buka tautan verifikasi yang kami kirim, atau minta tautan baru di bawah. Halaman terlindungi tetap tertutup sampai itu selesai.',
      resendHint:
        'Verifikasi menjaga keamanan akun tanpa mengubah peran atau status Anda.',
      signOutAction: 'Keluar',
      signOutFailure:
        'Proses keluar belum selesai. Coba lagi sebelum meninggalkan perangkat ini.',
    },
    forgot: {
      title: 'Lupa kata sandi?',
      description:
        'Masukkan alamat email akun Mahasiswa atau Dosen Anda. Jika cocok dengan akun, kami akan mengirim tautan reset.',
      emailHelper:
        'Gunakan alamat email yang terhubung ke akun Mahasiswa atau Dosen Anda.',
      submitLabel: 'Kirim tautan reset',
      submittingLabel: 'Mengirim tautan reset...',
      successTitle: 'Periksa kotak masuk Anda',
      successBody:
        'Jika akun dengan email ini ada, kami telah mengirim tautan reset. Periksa kotak masuk dan folder spam Anda.',
      errorTitle: 'Tautan reset gagal dikirim',
      alternateTitle: 'Yang dapat Anda lakukan sekarang',
      alternateItems: [
        'Masuk dengan kata sandi Anda saat ini jika masih mengingatnya.',
        'Hubungi administrator jika Anda tidak lagi dapat mengakses email Anda.',
      ],
      returnToLogin: 'Kembali ke halaman masuk',
    },
    reset: {
      title: 'Pilih kata sandi baru',
      description:
        'Masukkan kata sandi baru untuk akun Anda. Tautan ini hanya berlaku sekali dan kedaluwarsa 30 menit setelah dikirim.',
      missingTitle: 'Tautan reset tidak ada',
      missingBody:
        'Halaman ini tidak menerima token reset. Buka tautan dari email reset Anda, atau minta tautan baru.',
      malformedTitle: 'Tautan reset tidak dikenali',
      malformedBody:
        'Token pada tautan ini berformat tidak wajar. Minta tautan baru untuk melanjutkan.',
      invalidTitle: 'Tautan reset tidak valid atau kedaluwarsa',
      invalidBody:
        'Tautan reset ini tidak dapat digunakan lagi. Minta tautan baru lalu coba lagi.',
      passwordLabel: 'Kata sandi baru',
      confirmLabel: 'Konfirmasi kata sandi baru',
      passwordHelper: 'Gunakan 8 hingga 128 karakter.',
      submitLabel: 'Atur ulang kata sandi',
      submittingLabel: 'Mengatur ulang kata sandi...',
      successTitle: 'Kata sandi diatur ulang',
      successBody:
        'Kata sandi Anda telah diatur ulang. Masuk dengan kata sandi baru Anda.',
      errorTitle: 'Kata sandi gagal diatur ulang',
      returnToLogin: 'Kembali ke halaman masuk',
      requestNewLink: 'Minta tautan baru',
    },
    invite: {
      title: 'Undangan Dosen',
      description:
        'Buat akun Dosen dari undangan ini, atau masuk dengan email yang diundang lalu terima undangannya. Akses terikat pada email yang menerima undangan.',
      invalidTitle: 'Tautan undangan tidak valid',
      invalidBody:
        'Tautan tidak ada, rusak, atau sudah tidak berlaku. Minta undangan baru kepada tim Dosen.',
      unavailableTitle: 'Undangan tidak tersedia',
      unavailableBody:
        'Undangan ini tidak tersedia, kedaluwarsa, atau sudah dipakai. Tidak ada undangan yang dipakai sampai Anda membuat akun atau memilih menerima undangan yang valid.',
      errorTitle: 'Undangan belum dapat diperiksa',
      previewTitle: 'Alur onboarding Dosen',
      previewItems: [
        'Buka tautan undangan valid yang dikirim ke alamat email Dosen Anda.',
        'Belum memiliki akun i-serve? Buat akun Dosen langsung dengan nama dan kata sandi.',
        'Sudah memiliki akun yang memenuhi syarat? Masuk dengan email yang diundang lalu terima undangan.',
        'Setelah akun dibuat atau undangan diterima, dasbor administrasi terbuka.',
      ],
      gateNote:
        'Membuka atau melihat pratinjau tautan ini tidak memakai undangan dan tidak memberikan akses Dosen dengan sendirinya.',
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
        'Masuk menggunakan alamat email yang diundang. Undangan tetap tertaut di peramban ini untuk sementara waktu, sehingga Anda dapat menerimanya di sini setelah masuk tanpa membuka kembali tautan email.',
      signInAction: 'Masuk untuk melanjutkan',
      invitedEmail: (email) => `Email undangan: ${email}`,
      signedInAs: (email) => `Sedang masuk sebagai ${email}.`,
      mismatchTitle: 'Akun ini tidak cocok dengan undangan',
      mismatchBody:
        'Email akun yang sedang masuk tidak cocok dengan undangan ini. Keluar lalu masuk dengan alamat yang diundang, kemudian buka kembali undangan. Penerimaan tidak tersedia untuk akun saat ini.',
      acceptAction: 'Terima undangan',
      acceptingAction: 'Menerima...',
      acceptSuccess: 'Undangan diterima. Membuka dasbor Anda...',
      createSuccessTitle: 'Akun Dosen dibuat',
      createSuccess: 'Akun Dosen Anda siap. Membuka dasbor administrasi...',
      acceptErrorTitle: 'Gagal menerima undangan',
      switchAccountAction: 'Keluar dan gunakan akun lain',
      retryAction: 'Coba lagi',
    },
    inviteRegistration: {
      title: 'Buat akun Dosen',
      description:
        'Isi nama dan kata sandi untuk membuat akun Dosen dari undangan ini. Email undangan sudah tetap dan tidak dapat diubah di sini.',
      lockedEmailLabel: 'Email undangan',
      lockedEmailNote:
        'Email ini menerima undangan dan terkunci. Anda tidak dapat mengubahnya.',
      nameLabel: 'Nama lengkap',
      namePlaceholder: 'Nama lengkap Anda',
      passwordHelper:
        'Gunakan 8 hingga 128 karakter. Pilih kata sandi yang tidak Anda pakai di layanan lain.',
      confirmLabel: 'Konfirmasi kata sandi',
      submitLabel: 'Buat Akun Dosen',
      submittingLabel: 'Membuat akun Dosen...',
      expiryLine: (expiresAt) => `Undangan ini berlaku sampai ${expiresAt}.`,
      lecturerAccessNote:
        'Tindakan ini membuat akun Dosen dengan akses ke dasbor administrasi.',
      errorTitle: 'Akun Dosen gagal dibuat',
      genericError:
        'Akun belum dapat dibuat saat ini. Periksa kembali isian Anda lalu coba lagi.',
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
        'Fondasi ini: masuk dengan Google belum aktif; pemulihan kata sandi tersedia melalui email.',
    },
  },
};

export function getAuthCopy(locale: UiLocale): AuthCopy {
  return AUTH_COPY[locale];
}
