import type { UiLocale, UiRole } from '@/lib/ui/types';

/**
 * Copy shared by the Student and Lecturer account settings pages.
 *
 * Both roles render the same sections (profile, interface language, security)
 * from `AccountSettingsView`. Only the surrounding surfaces (page title,
 * workspace breadcrumb, role noun) stay role specific, so shared strings live
 * here once instead of drifting between the two role dictionaries.
 */
export interface WorkspaceSettingsCopy {
  title: string;
  accountPreferencesTitle: string;
  accountPreferencesDescription: string;
  nameLabel: string;
  emailLabel: string;
  slugLabel: string;
  languageLabel: string;
  languageHelper: string;
  localeSavedFeedback: string;
  localeSaveError: string;
  timeZoneLabel: string;
  timeZoneHelper: string;
  timeZoneSavedFeedback: string;
  timeZoneSaveError: string;
  appearanceLabel: string;
  appearanceDescription: string;
  darkModeOption: string;
  lightModeOption: string;
  appearanceSaved: string;
  securityTitle: string;
  securityDescription: string;
  editProfileDescription: string;
  nameRequired: string;
  nameTooShort: string;
  saveProfileAction: string;
  profileSavedFeedback: string;
  profileSaveError: string;
  staleProfileError: string;
  changePasswordTitle: string;
  changePasswordDescription: string;
  currentPasswordLabel: string;
  newPasswordLabel: string;
  confirmPasswordLabel: string;
  currentPasswordRequired: string;
  newPasswordMinLength: string;
  newPasswordSameAsCurrent: string;
  confirmPasswordMismatch: string;
  showPasswordsLabel: string;
  savePasswordAction: string;
  passwordSavedFeedback: string;
  passwordInvalidCurrent: string;
  passwordSaveError: string;
  cancelAction: string;
}

export interface SharedSettingsCopy {
  title: string;
  description: string;
  profileTitle: string;
  profileDescription: string;
  nameLabel: string;
  emailLabel: string;
  roleLabel: string;
  createdLabel: string;
  updatedLabel: string;
  profileNotice: string;
  languageTitle: string;
  languageDescription: string;
  localePolicyNote: string;
  securityTitle: string;
  securityDescription: string;
  authMethodLabel: string;
  authMethodValue: string;
  methodActiveBadge: string;
  passwordResetLabel: string;
  passwordResetDescription: string;
  passwordResetAction: string;
  googleLinkLabel: string;
  googleLinkUnavailable: string;
  notConnectedBadge: string;
  signOutTitle: string;
  signOutDescription: string;
  signOutAction: string;
  signOutError: string;
  workspace: WorkspaceSettingsCopy;
  signInMethods: SignInMethodsCopy;
}

/**
 * Copy for the shared "Sign-in methods" section rendered by both Student and
 * Lecturer settings. Descriptions that embed backend values are functions so
 * the card never assembles localized sentences on its own.
 */
export interface SignInMethodsCopy {
  title: string;
  description: string;
  loadingLabel: string;
  loadErrorTitle: string;
  loadErrorBody: string;
  retryAction: string;
  passwordMethodTitle: string;
  passwordMethodSetDescription: string;
  passwordMethodMissingDescription: string;
  passwordMethodSetBadge: string;
  passwordMethodMissingBadge: string;
  googleMethodTitle: string;
  googleConnectedDescription: (email: string, linkedAt: string) => string;
  googleConnectedNoDateDescription: (email: string) => string;
  googleMissingDescription: string;
  googleConnectedBadge: string;
  connectAction: string;
  disconnectAction: string;
  disconnectPasswordLabel: string;
  disconnectPasswordDescription: string;
  disconnectPasswordRequired: string;
  disconnectBlockedTitle: string;
  disconnectBlockedBody: string;
  disconnectSuccess: string;
  linkRecoveryTitle: string;
  linkRecoveryBody: string;
  setPasswordTitle: string;
  setPasswordDescription: string;
  setPasswordNewLabel: string;
  setPasswordConfirmLabel: string;
  setPasswordMinLength: string;
  setPasswordMaxLength: string;
  setPasswordMismatch: string;
  setPasswordAction: string;
  setPasswordSuccess: string;
  reauthRequiredBody: string;
  reauthGoogleAction: string;
  changePasswordUnavailableTitle: string;
  changePasswordUnavailableBody: string;
  pendingLabel: string;
  statusRegionLabel: string;
  errorGeneric: string;
  errorUnauthenticated: string;
  errorEmailNotVerified: string;
  errorAccountInactive: string;
  errorPermissionDenied: string;
  errorProviderUnavailable: string;
  errorValidation: string;
  errorPreconditionRequired: string;
  errorInvalidTransition: string;
  errorRateLimited: string;
}

const SHARED_SETTINGS_COPY: Record<UiLocale, SharedSettingsCopy> = {
  en: {
    title: 'Account Settings',
    description:
      'Your authenticated profile, interface language, and security controls.',
    profileTitle: 'Authenticated profile',
    profileDescription: 'Identity attributes returned by the session guard.',
    nameLabel: 'Full name',
    emailLabel: 'Email address',
    roleLabel: 'Account role',
    createdLabel: 'Created at',
    updatedLabel: 'Last updated',
    profileNotice:
      'This profile comes from your live session. Contact your administrator for changes to your email address or password.',
    languageTitle: 'Interface language',
    languageDescription:
      'Switch UI chrome between English and Indonesian. Hospitality practice content stays in English.',
    localePolicyNote: 'Your language choice applies to the current session.',
    securityTitle: 'Security and sign-in methods',
    securityDescription:
      'Review the authentication capabilities available for your account.',
    authMethodLabel: 'Email and password',
    authMethodValue: 'Signed in with your email and password account.',
    methodActiveBadge: 'Active',
    passwordResetLabel: 'Password recovery',
    passwordResetDescription:
      'Send a reset link to your email address. The link expires after 30 minutes.',
    passwordResetAction: 'Send reset link',
    googleLinkLabel: 'Google account linking',
    googleLinkUnavailable: 'Google sign-in is not linked to this account.',
    notConnectedBadge: 'Not connected',
    signOutTitle: 'Active session',
    signOutDescription: 'Signing out ends your current authentication session.',
    signOutAction: 'Sign out',
    signOutError: 'Unable to sign out right now. Try again.',
    workspace: {
      title: 'Account Settings',
      accountPreferencesTitle: 'Account & preferences',
      accountPreferencesDescription:
        'Account details, interface language, and theme preference.',
      nameLabel: 'Display name',
      emailLabel: 'Email address',
      slugLabel: 'Account identifier',
      languageLabel: 'Interface language',
      languageHelper:
        'Switch menus and controls between English and Indonesian. Exercises stay in English.',
      localeSavedFeedback: 'Language saved to your account.',
      localeSaveError: 'Language was not saved. Try again.',
      timeZoneLabel: 'Time zone',
      timeZoneHelper: 'Dates, times and day boundaries follow this zone.',
      timeZoneSavedFeedback: 'Time zone saved to your account.',
      timeZoneSaveError: 'Time zone was not saved. Try again.',
      appearanceLabel: 'Appearance',
      appearanceDescription:
        'Switch between dark and light mode. Your preference syncs across devices.',
      darkModeOption: 'Dark mode',
      lightModeOption: 'Light mode',
      appearanceSaved: 'Appearance saved to your account.',
      securityTitle: 'Profile and password',
      securityDescription:
        'Update your display name or change your current account password.',
      editProfileDescription: 'Save your display name across the workspace.',
      nameRequired: 'Display name is required.',
      nameTooShort: 'Display name must be at least 2 characters.',
      saveProfileAction: 'Save profile',
      profileSavedFeedback: 'Display name updated.',
      profileSaveError: 'Unable to update your profile right now.',
      staleProfileError:
        'Your profile was updated elsewhere. The latest state has been loaded, please submit again.',
      changePasswordTitle: 'Change password',
      changePasswordDescription:
        'Enter your current password to set a new password (minimum 8 characters).',
      currentPasswordLabel: 'Current password',
      newPasswordLabel: 'New password',
      confirmPasswordLabel: 'Confirm new password',
      currentPasswordRequired: 'Current password is required.',
      newPasswordMinLength: 'New password must be at least 8 characters.',
      newPasswordSameAsCurrent:
        'New password must differ from your current password.',
      confirmPasswordMismatch: 'Password confirmation does not match.',
      showPasswordsLabel: 'Show passwords',
      savePasswordAction: 'Update password',
      passwordSavedFeedback: 'Password updated successfully.',
      passwordInvalidCurrent: 'Your current password is incorrect.',
      passwordSaveError: 'Unable to update password. Please try again.',
      cancelAction: 'Cancel',
    },
    signInMethods: {
      title: 'Sign-in methods',
      description:
        'Choose how you sign in. Every change is confirmed by your server session.',
      loadingLabel: 'Loading your sign-in methods…',
      loadErrorTitle: 'Unable to load sign-in methods',
      loadErrorBody:
        'We could not read the current sign-in methods for your account.',
      retryAction: 'Retry',
      passwordMethodTitle: 'Email and password',
      passwordMethodSetDescription:
        'You can sign in with your email address and password.',
      passwordMethodMissingDescription:
        'No password is set. Add one so you can sign in without Google.',
      passwordMethodSetBadge: 'Active',
      passwordMethodMissingBadge: 'Not set',
      googleMethodTitle: 'Google',
      googleConnectedDescription: (email, linkedAt) =>
        `Connected as ${email}, linked ${linkedAt}.`,
      googleConnectedNoDateDescription: (email) => `Connected as ${email}.`,
      googleMissingDescription:
        'Sign in with your Google account. Connecting links it to this account.',
      googleConnectedBadge: 'Connected',
      connectAction: 'Connect Google',
      disconnectAction: 'Disconnect Google',
      disconnectPasswordLabel: 'Confirm your password',
      disconnectPasswordDescription:
        'Your current password confirms this change.',
      disconnectPasswordRequired: 'Enter your password to disconnect Google.',
      disconnectBlockedTitle: 'Keep at least one sign-in method',
      disconnectBlockedBody:
        'Add a password first. Google is your only way to sign in right now.',
      disconnectSuccess: 'Google disconnected from this account.',
      linkRecoveryTitle: 'Google was not connected',
      linkRecoveryBody:
        'The guided connection did not finish. Nothing changed. Connect Google again below to retry.',
      setPasswordTitle: 'Set a password',
      setPasswordDescription:
        'Add an email and password sign-in to this Google account.',
      setPasswordNewLabel: 'New password',
      setPasswordConfirmLabel: 'Confirm new password',
      setPasswordMinLength: 'Password must be at least 8 characters.',
      setPasswordMaxLength: 'Password must be at most 128 characters.',
      setPasswordMismatch: 'Password confirmation does not match.',
      setPasswordAction: 'Set password',
      setPasswordSuccess:
        'Password added. You can now sign in with email and password or Google.',
      reauthRequiredBody:
        'Your session is too old for this change. Sign in with Google again to continue.',
      reauthGoogleAction: 'Sign in with Google again',
      changePasswordUnavailableTitle: 'No password to change',
      changePasswordUnavailableBody:
        'This account signs in with Google only. Set a password to enable password changes.',
      pendingLabel: 'Working…',
      statusRegionLabel: 'Sign-in method status',
      errorGeneric: 'Something went wrong. Try again.',
      errorUnauthenticated: 'Your session ended. Sign in again to continue.',
      errorEmailNotVerified: 'Verify your email address before changing this.',
      errorAccountInactive:
        'Your account is inactive. Contact an administrator.',
      errorPermissionDenied:
        'The password you entered does not match this account.',
      errorProviderUnavailable:
        'Google sign-in is unavailable right now. Try again later.',
      errorValidation: 'Check the values you entered and try again.',
      errorPreconditionRequired: 'Sign in again before making this change.',
      errorInvalidTransition:
        'This change is not allowed for your account right now.',
      errorRateLimited: 'Too many attempts. Wait a moment and try again.',
    },
  },
  id: {
    title: 'Pengaturan Akun',
    description:
      'Profil terautentikasi, bahasa antarmuka, dan kontrol keamanan Anda.',
    profileTitle: 'Profil terautentikasi',
    profileDescription:
      'Atribut identitas yang dikembalikan oleh pemeriksaan sesi.',
    nameLabel: 'Nama lengkap',
    emailLabel: 'Alamat email',
    roleLabel: 'Peran akun',
    createdLabel: 'Dibuat pada',
    updatedLabel: 'Terakhir diperbarui',
    profileNotice:
      'Profil ini berasal dari sesi Anda. Hubungi administrator untuk perubahan alamat email atau kata sandi.',
    languageTitle: 'Bahasa antarmuka',
    languageDescription:
      'Ubah tampilan antarmuka antara Bahasa Inggris dan Bahasa Indonesia. Konten latihan perhotelan tetap berbahasa Inggris.',
    localePolicyNote: 'Pilihan bahasa Anda berlaku untuk sesi ini.',
    securityTitle: 'Keamanan dan metode masuk',
    securityDescription:
      'Tinjau kapabilitas autentikasi yang tersedia untuk akun Anda.',
    authMethodLabel: 'Email dan kata sandi',
    authMethodValue: 'Masuk menggunakan akun email dan kata sandi Anda.',
    methodActiveBadge: 'Aktif',
    passwordResetLabel: 'Pemulihan kata sandi',
    passwordResetDescription:
      'Kirim tautan reset ke alamat email Anda. Tautan berlaku 30 menit.',
    passwordResetAction: 'Kirim tautan reset',
    googleLinkLabel: 'Tautan akun Google',
    googleLinkUnavailable: 'Masuk dengan Google belum ditautkan ke akun ini.',
    notConnectedBadge: 'Belum terhubung',
    signOutTitle: 'Sesi aktif',
    signOutDescription:
      'Keluar akan mengakhiri sesi autentikasi Anda saat ini.',
    signOutAction: 'Keluar',
    signOutError: 'Tidak dapat keluar saat ini. Silakan coba lagi.',
    workspace: {
      title: 'Pengaturan Akun',
      accountPreferencesTitle: 'Akun & preferensi',
      accountPreferencesDescription:
        'Detail akun, bahasa antarmuka, dan preferensi tema.',
      nameLabel: 'Nama tampilan',
      emailLabel: 'Alamat email',
      slugLabel: 'Pengenal akun',
      languageLabel: 'Bahasa antarmuka',
      languageHelper:
        'Ubah bahasa menu dan kontrol antara Inggris dan Indonesia. Materi latihan tetap berbahasa Inggris.',
      localeSavedFeedback: 'Bahasa tersimpan di akun Anda.',
      localeSaveError: 'Bahasa belum tersimpan. Coba lagi.',
      timeZoneLabel: 'Zona waktu',
      timeZoneHelper: 'Tanggal, jam, dan pergantian hari mengikuti zona ini.',
      timeZoneSavedFeedback: 'Zona waktu tersimpan di akun Anda.',
      timeZoneSaveError: 'Zona waktu belum tersimpan. Coba lagi.',
      appearanceLabel: 'Tampilan',
      appearanceDescription:
        'Beralih antara mode gelap dan terang. Preferensi Anda tersimpan di semua perangkat.',
      darkModeOption: 'Mode gelap',
      lightModeOption: 'Mode terang',
      appearanceSaved: 'Tampilan tersimpan di akun Anda.',
      securityTitle: 'Profil dan kata sandi',
      securityDescription:
        'Perbarui nama tampilan atau ubah kata sandi akun Anda saat ini.',
      editProfileDescription:
        'Simpan nama tampilan yang ditampilkan di ruang kerja.',
      nameRequired: 'Nama tampilan wajib diisi.',
      nameTooShort: 'Nama tampilan minimal 2 karakter.',
      saveProfileAction: 'Simpan profil',
      profileSavedFeedback: 'Nama tampilan diperbarui.',
      profileSaveError: 'Tidak dapat memperbarui profil saat ini.',
      staleProfileError:
        'Profil Anda berubah di tempat lain. Data terbaru telah dimuat, silakan simpan ulang.',
      changePasswordTitle: 'Ubah kata sandi',
      changePasswordDescription:
        'Masukkan kata sandi saat ini untuk mengatur kata sandi baru (minimal 8 karakter).',
      currentPasswordLabel: 'Kata sandi saat ini',
      newPasswordLabel: 'Kata sandi baru',
      confirmPasswordLabel: 'Konfirmasi kata sandi baru',
      currentPasswordRequired: 'Kata sandi saat ini wajib diisi.',
      newPasswordMinLength: 'Kata sandi baru minimal 8 karakter.',
      newPasswordSameAsCurrent:
        'Kata sandi baru harus berbeda dari kata sandi saat ini.',
      confirmPasswordMismatch: 'Konfirmasi kata sandi tidak cocok.',
      showPasswordsLabel: 'Tampilkan kata sandi',
      savePasswordAction: 'Perbarui kata sandi',
      passwordSavedFeedback: 'Kata sandi berhasil diperbarui.',
      passwordInvalidCurrent: 'Kata sandi saat ini tidak sesuai.',
      passwordSaveError:
        'Tidak dapat memperbarui kata sandi. Silakan coba lagi.',
      cancelAction: 'Batal',
    },
    signInMethods: {
      title: 'Metode masuk',
      description:
        'Pilih cara Anda masuk. Setiap perubahan dikonfirmasi oleh sesi server Anda.',
      loadingLabel: 'Memuat metode masuk Anda…',
      loadErrorTitle: 'Tidak dapat memuat metode masuk',
      loadErrorBody:
        'Kami tidak dapat membaca metode masuk akun Anda saat ini.',
      retryAction: 'Coba lagi',
      passwordMethodTitle: 'Email dan kata sandi',
      passwordMethodSetDescription:
        'Anda dapat masuk dengan alamat email dan kata sandi.',
      passwordMethodMissingDescription:
        'Belum ada kata sandi. Tambahkan agar Anda dapat masuk tanpa Google.',
      passwordMethodSetBadge: 'Aktif',
      passwordMethodMissingBadge: 'Belum diatur',
      googleMethodTitle: 'Google',
      googleConnectedDescription: (email, linkedAt) =>
        `Terhubung sebagai ${email}, ditautkan ${linkedAt}.`,
      googleConnectedNoDateDescription: (email) =>
        `Terhubung sebagai ${email}.`,
      googleMissingDescription:
        'Masuk dengan akun Google Anda. Menautkan akan menghubungkannya ke akun ini.',
      googleConnectedBadge: 'Terhubung',
      connectAction: 'Tautkan Google',
      disconnectAction: 'Putuskan Google',
      disconnectPasswordLabel: 'Konfirmasi kata sandi Anda',
      disconnectPasswordDescription:
        'Kata sandi Anda mengonfirmasi perubahan ini.',
      disconnectPasswordRequired:
        'Masukkan kata sandi untuk memutuskan Google.',
      disconnectBlockedTitle: 'Pertahankan minimal satu metode masuk',
      disconnectBlockedBody:
        'Tambahkan kata sandi terlebih dahulu. Google adalah satu-satunya cara masuk Anda saat ini.',
      disconnectSuccess: 'Google diputuskan dari akun ini.',
      linkRecoveryTitle: 'Google belum terhubung',
      linkRecoveryBody:
        'Penautan terpandu belum selesai. Tidak ada yang berubah. Tautkan Google lagi di bawah untuk mencoba ulang.',
      setPasswordTitle: 'Atur kata sandi',
      setPasswordDescription:
        'Tambahkan metode masuk email dan kata sandi ke akun Google ini.',
      setPasswordNewLabel: 'Kata sandi baru',
      setPasswordConfirmLabel: 'Konfirmasi kata sandi baru',
      setPasswordMinLength: 'Kata sandi minimal 8 karakter.',
      setPasswordMismatch: 'Konfirmasi kata sandi tidak cocok.',
      setPasswordMaxLength: 'Kata sandi maksimal 128 karakter.',
      setPasswordAction: 'Atur kata sandi',
      setPasswordSuccess:
        'Kata sandi ditambahkan. Kini Anda dapat masuk dengan email dan kata sandi atau Google.',
      reauthRequiredBody:
        'Sesi Anda terlalu lama untuk perubahan ini. Masuk lagi dengan Google untuk melanjutkan.',
      reauthGoogleAction: 'Masuk lagi dengan Google',
      changePasswordUnavailableTitle: 'Tidak ada kata sandi untuk diubah',
      changePasswordUnavailableBody:
        'Akun ini hanya masuk dengan Google. Atur kata sandi agar perubahan kata sandi aktif.',
      pendingLabel: 'Memproses…',
      statusRegionLabel: 'Status metode masuk',
      errorGeneric: 'Terjadi kesalahan. Silakan coba lagi.',
      errorUnauthenticated: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.',
      errorEmailNotVerified:
        'Verifikasi alamat email Anda sebelum mengubah ini.',
      errorAccountInactive: 'Akun Anda tidak aktif. Hubungi administrator.',
      errorPermissionDenied:
        'Kata sandi yang Anda masukkan tidak cocok dengan akun ini.',
      errorProviderUnavailable:
        'Masuk dengan Google tidak tersedia saat ini. Coba lagi nanti.',
      errorValidation: 'Periksa nilai yang Anda masukkan dan coba lagi.',
      errorPreconditionRequired: 'Masuk lagi sebelum melakukan perubahan ini.',
      errorInvalidTransition:
        'Perubahan ini tidak diizinkan untuk akun Anda saat ini.',
      errorRateLimited:
        'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
    },
  },
};

export function getSharedSettingsCopy(locale: UiLocale): SharedSettingsCopy {
  return SHARED_SETTINGS_COPY[locale];
}

export type SettingsRole = UiRole;
