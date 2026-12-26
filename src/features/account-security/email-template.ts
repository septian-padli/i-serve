import { formatEmailTimestamp } from '@/infrastructure/email/format';
import {
  escapeHtml,
  renderBrandHeader,
  renderCtaButton,
  renderEditorialHeader,
  renderEmailDocument,
  renderEmailFooter,
  renderLanguageSeparator,
  renderSupportingBlock,
} from '@/infrastructure/email/template';
import { EMAIL_THEME } from '@/infrastructure/email/theme';
import type { TimeZone } from '@/lib/time-zone';

export type SignInMethodChangeEvent =
  'google_connected' | 'google_disconnected' | 'password_added';

export interface SignInMethodChangeEmail {
  subject: string;
  text: string;
  html: string;
}

export interface SignInMethodChangeEmailParams {
  event: SignInMethodChangeEvent;
  occurredAt: Date;
  timeZone?: TimeZone;
  settingsUrl: string;
}

const { colors, fonts } = EMAIL_THEME;

/** Bilingual subject lines keyed by the change that occurred. */
const SUBJECTS: Record<SignInMethodChangeEvent, string> = {
  google_connected:
    'Google sign-in connected to your i-serve account / Google terhubung ke akun i-serve Anda',
  google_disconnected:
    'Google sign-in disconnected from your i-serve account / Google diputus dari akun i-serve Anda',
  password_added:
    'Password added to your i-serve account / Kata sandi ditambahkan ke akun i-serve Anda',
};

interface LocalizedContent {
  eyebrow: string;
  headline: string;
  body: string;
  changeTitle: string;
  changeBody: (timestamp: string) => string;
  ctaLabel: string;
  guidanceEyebrow: string;
  guidanceTitle: string;
  guidanceBody: string;
}

const ENGLISH: LocalizedContent = {
  eyebrow: 'Account security',
  headline: 'Your sign-in methods changed.',
  body: 'This is a notification that a sign-in method on your i-serve account changed. If you made this change, no action is needed.',
  changeTitle: 'Sign-in method updated',
  changeBody: (timestamp) =>
    `Your i-serve account sign-in methods were updated on ${timestamp}.`,
  ctaLabel: 'Review sign-in methods',
  guidanceEyebrow: 'Security',
  guidanceTitle: 'Not you?',
  guidanceBody:
    'If you did not make this change, review your sign-in methods immediately and secure your account. Never share passwords or verification codes with anyone.',
};

const INDONESIAN: LocalizedContent = {
  eyebrow: 'Keamanan akun',
  headline: 'Metode masuk Anda berubah.',
  body: 'Ini adalah pemberitahuan bahwa metode masuk pada akun i-serve Anda berubah. Jika Anda yang melakukan perubahan ini, tidak ada tindakan yang diperlukan.',
  changeTitle: 'Metode masuk diperbarui',
  changeBody: (timestamp) =>
    `Metode masuk akun i-serve Anda diperbarui pada ${timestamp}.`,
  ctaLabel: 'Tinjau metode masuk',
  guidanceEyebrow: 'Keamanan',
  guidanceTitle: 'Bukan Anda?',
  guidanceBody:
    'Jika Anda tidak melakukan perubahan ini, segera tinjau metode masuk Anda dan amankan akun. Jangan pernah membagikan kata sandi atau kode verifikasi kepada siapa pun.',
};

/** Human-readable summary of the change, in both languages. */
const CHANGE_SUMMARY: Record<
  SignInMethodChangeEvent,
  { english: string; indonesian: string }
> = {
  google_connected: {
    english:
      'Google sign-in was connected, so you can now sign in with Google.',
    indonesian:
      'Masuk dengan Google dihubungkan, sehingga Anda kini dapat masuk menggunakan Google.',
  },
  google_disconnected: {
    english:
      'Google sign-in was disconnected, so that method can no longer be used to sign in.',
    indonesian:
      'Masuk dengan Google diputus, sehingga metode tersebut tidak dapat lagi digunakan untuk masuk.',
  },
  password_added: {
    english:
      'A password was added, so you can now sign in with your email address and password.',
    indonesian:
      'Kata sandi ditambahkan, sehingga Anda kini dapat masuk dengan alamat email dan kata sandi.',
  },
};

function spacerRow(heightPx: number): string {
  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '  <tr>',
    `    <td height="${heightPx}" style="height: ${heightPx}px; font-size: 1px; line-height: 1px;">&nbsp;</td>`,
    '  </tr>',
    '</table>',
  ].join('\n');
}

function bodyParagraph(html: string): string {
  return `<p style="margin: 0 0 22px 0; font-family: ${fonts.body}; font-size: 16px; font-weight: 400; line-height: 1.6; color: ${colors.inkSoft};">${html}</p>`;
}

/**
 * Bilingual (English first, Indonesian second) security notification for a
 * sign-in method change.
 *
 * The message carries only the settings URL and a timestamp. It never
 * embeds tokens, passwords, provider identifiers, or personal data, and it
 * references no external resource or tracking pixel.
 */
export function buildSignInMethodChangeEmail(
  params: SignInMethodChangeEmailParams,
): SignInMethodChangeEmail {
  const subject = SUBJECTS[params.event];
  const timestamp = formatEmailTimestamp(params.occurredAt, params.timeZone);
  const summary = CHANGE_SUMMARY[params.event];

  const text = [
    'i-serve — Beyond the Menu (English for Hospitality)',
    '',
    'ACCOUNT SECURITY',
    'Your sign-in methods changed.',
    ENGLISH.body,
    '',
    summary.english,
    `Changed: ${timestamp}`,
    `Review sign-in methods: ${params.settingsUrl}`,
    '',
    'If you did not make this change, review your sign-in methods immediately and secure your account.',
    'Never share passwords or verification codes with anyone.',
    '',
    'KEAMANAN AKUN',
    'Metode masuk Anda berubah.',
    INDONESIAN.body,
    '',
    summary.indonesian,
    `Diubah: ${timestamp}`,
    `Tinjau metode masuk: ${params.settingsUrl}`,
    '',
    'Jika Anda tidak melakukan perubahan ini, segera tinjau metode masuk Anda dan amankan akun.',
    'Jangan pernah membagikan kata sandi atau kode verifikasi kepada siapa pun.',
  ].join('\n');

  const englishSection = [
    '<div lang="en">',
    renderEditorialHeader({
      eyebrow: ENGLISH.eyebrow,
      headline: ENGLISH.headline,
    }),
    spacerRow(22),
    bodyParagraph(ENGLISH.body),
    renderSupportingBlock({
      title: ENGLISH.changeTitle,
      body: `${summary.english} ${ENGLISH.changeBody(timestamp)}`,
      tone: 'paper',
    }),
    spacerRow(20),
    `<p style="margin: 0 0 14px 0;">${renderCtaButton({
      href: params.settingsUrl,
      label: ENGLISH.ctaLabel,
      variant: 'primary',
    })}</p>`,
    spacerRow(4),
    renderSupportingBlock({
      eyebrow: ENGLISH.guidanceEyebrow,
      title: ENGLISH.guidanceTitle,
      body: ENGLISH.guidanceBody,
      tone: 'deep',
    }),
    '</div>',
  ].join('\n');

  const indonesianSection = [
    '<div lang="id">',
    `<p style="margin: 0 0 8px 0; font-family: ${fonts.body}; font-size: 11px; font-weight: 700; line-height: 1.3; letter-spacing: 0.1em; text-transform: uppercase; color: ${colors.brandFuchsiaDeep};">${escapeHtml(INDONESIAN.eyebrow)}</p>`,
    `<h2 class="email-h2" style="margin: 0 0 14px 0; font-family: ${fonts.display}; font-size: 24px; font-weight: 700; line-height: 1.2; letter-spacing: -0.015em; color: ${colors.ink};">${escapeHtml(INDONESIAN.headline)}</h2>`,
    `<p style="margin: 0 0 22px 0; font-family: ${fonts.body}; font-size: 15px; font-weight: 400; line-height: 1.6; color: ${colors.inkSoft};">${escapeHtml(INDONESIAN.body)}</p>`,
    renderSupportingBlock({
      title: INDONESIAN.changeTitle,
      body: `${summary.indonesian} ${INDONESIAN.changeBody(timestamp)}`,
      tone: 'paper',
    }),
    spacerRow(20),
    `<p style="margin: 0 0 14px 0;">${renderCtaButton({
      href: params.settingsUrl,
      label: INDONESIAN.ctaLabel,
      variant: 'primary',
    })}</p>`,
    spacerRow(4),
    renderSupportingBlock({
      eyebrow: INDONESIAN.guidanceEyebrow,
      title: INDONESIAN.guidanceTitle,
      body: INDONESIAN.guidanceBody,
      tone: 'deep',
    }),
    '</div>',
  ].join('\n');

  const html = renderEmailDocument({
    title: subject,
    preheader: `Your i-serve sign-in methods changed on ${timestamp}. / Metode masuk i-serve Anda berubah pada ${timestamp}.`,
    lang: 'en',
    brandHeaderHtml: renderBrandHeader({
      markText: 'iS',
      wordmark: 'i-serve',
      subtitle: 'Beyond the Menu',
    }),
    bodyHtml: [
      englishSection,
      renderLanguageSeparator('Bahasa Indonesia'),
      indonesianSection,
    ].join('\n'),
    footerHtml: renderEmailFooter(),
  });

  return { subject, text, html };
}
