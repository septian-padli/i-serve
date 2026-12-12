import type { UiLocale, UiRole } from '@/lib/ui/types';

/**
 * Copy shared by the Student and Lecturer account settings pages.
 *
 * Both roles render the same sections (profile, interface language, security)
 * from `AccountSettingsView`. Only the surrounding surfaces (page title,
 * workspace breadcrumb, role noun) stay role specific, so shared strings live
 * here once instead of drifting between the two role dictionaries.
 */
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
  },
};

export function getSharedSettingsCopy(locale: UiLocale): SharedSettingsCopy {
  return SHARED_SETTINGS_COPY[locale];
}

export type SettingsRole = UiRole;
