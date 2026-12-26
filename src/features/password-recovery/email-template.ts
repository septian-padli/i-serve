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

export interface PasswordResetEmail {
  subject: string;
  text: string;
  html: string;
}

const SUBJECT = 'Reset your i-serve password / Atur ulang kata sandi i-serve';
const ENGLISH_SECURITY_NOTICE =
  'If you did not request this, ignore the email; your password is unchanged.';
const INDONESIAN_SECURITY_NOTICE =
  'Jika Anda tidak meminta ini, abaikan email ini; kata sandi Anda tidak berubah.';
const { colors, fonts } = EMAIL_THEME;

function spacerRow(heightPx: number): string {
  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '  <tr>',
    `    <td height="${heightPx}" style="height: ${heightPx}px; font-size: 1px; line-height: 1px;">&nbsp;</td>`,
    '  </tr>',
    '</table>',
  ].join('\n');
}

/**
 * Bilingual (English first, Indonesian second) password reset email.
 *
 * The message carries only the reset URL; the reset token is never rendered as
 * a separate value and no external resource is referenced.
 */
export function buildPasswordResetEmail(params: {
  resetUrl: string;
  expiresAt: Date;
  timeZone?: TimeZone;
}): PasswordResetEmail {
  const expiryStamp = formatEmailTimestamp(params.expiresAt, params.timeZone);
  const safeExpiry = escapeHtml(expiryStamp);

  const text = [
    'i-serve — Beyond the Menu (English for Hospitality)',
    '',
    'RESET YOUR PASSWORD',
    'Reset your password.',
    'We received a request to reset the password for your i-serve account.',
    'This link expires in 30 minutes.',
    `Reset password: ${params.resetUrl}`,
    `Link expiry: ${expiryStamp}`,
    ENGLISH_SECURITY_NOTICE,
    '',
    'ATUR ULANG KATA SANDI',
    'Atur ulang kata sandi Anda.',
    'Kami menerima permintaan untuk mengatur ulang kata sandi akun i-serve Anda.',
    'Tautan ini berlaku selama 30 menit.',
    `Atur ulang kata sandi: ${params.resetUrl}`,
    `Masa berlaku tautan: ${expiryStamp}`,
    INDONESIAN_SECURITY_NOTICE,
  ].join('\n');

  const englishSection = [
    '<div lang="en">',
    renderEditorialHeader({
      eyebrow: 'Password recovery',
      headline: 'Reset your password.',
    }),
    spacerRow(22),
    `<p style="margin: 0 0 22px 0; font-family: ${fonts.body}; font-size: 16px; font-weight: 400; line-height: 1.6; color: ${colors.inkSoft};">We received a request to reset the password for your i-serve account. Choose a new password to continue learning beyond the menu.</p>`,
    renderCtaButton({
      href: params.resetUrl,
      label: 'Reset password',
      variant: 'primary',
    }),
    `<p style="margin: 12px 0 0 0; font-family: ${fonts.body}; font-size: 13px; font-weight: 400; line-height: 1.5; color: ${colors.inkMuted};">This link expires in 30 minutes. Link expiry: <strong style="color: ${colors.ink}; font-weight: 600;">${safeExpiry}</strong></p>`,
    spacerRow(18),
    renderSupportingBlock({
      eyebrow: 'Security',
      title: 'Did you request this?',
      body: ENGLISH_SECURITY_NOTICE,
      tone: 'deep',
    }),
    '</div>',
  ].join('\n');

  const indonesianSection = [
    '<div lang="id">',
    `<p style="margin: 0 0 8px 0; font-family: ${fonts.body}; font-size: 11px; font-weight: 700; line-height: 1.3; letter-spacing: 0.1em; text-transform: uppercase; color: ${colors.brandFuchsiaDeep};">Pemulihan kata sandi</p>`,
    `<h2 class="email-h2" style="margin: 0 0 14px 0; font-family: ${fonts.display}; font-size: 24px; font-weight: 700; line-height: 1.2; letter-spacing: -0.015em; color: ${colors.ink};">Atur ulang kata sandi Anda.</h2>`,
    `<p style="margin: 0 0 22px 0; font-family: ${fonts.body}; font-size: 15px; font-weight: 400; line-height: 1.6; color: ${colors.inkSoft};">Kami menerima permintaan untuk mengatur ulang kata sandi akun i-serve Anda. Pilih kata sandi baru untuk melanjutkan pembelajaran beyond the menu.</p>`,
    renderCtaButton({
      href: params.resetUrl,
      label: 'Atur ulang kata sandi',
      variant: 'primary',
    }),
    `<p style="margin: 12px 0 0 0; font-family: ${fonts.body}; font-size: 13px; font-weight: 400; line-height: 1.5; color: ${colors.inkMuted};">Tautan ini berlaku selama 30 menit. Masa berlaku tautan: <strong style="color: ${colors.ink}; font-weight: 600;">${safeExpiry}</strong></p>`,
    spacerRow(18),
    renderSupportingBlock({
      eyebrow: 'Keamanan',
      title: 'Apakah Anda meminta ini?',
      body: INDONESIAN_SECURITY_NOTICE,
      tone: 'deep',
    }),
    '</div>',
  ].join('\n');

  const html = renderEmailDocument({
    title: SUBJECT,
    preheader:
      'Reset your i-serve password. This link expires in 30 minutes. / Atur ulang kata sandi i-serve. Tautan ini berlaku selama 30 menit.',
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

  return { subject: SUBJECT, text, html };
}
