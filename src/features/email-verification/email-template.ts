import { formatEmailTimestamp } from '../../infrastructure/email/format';
import { EMAIL_THEME } from '../../infrastructure/email/theme';
import {
  escapeHtml,
  renderBrandHeader,
  renderCtaButton,
  renderEditorialHeader,
  renderEmailDocument,
  renderEmailFooter,
  renderLanguageSeparator,
  renderSupportingBlock,
} from '../../infrastructure/email/template';
import type { TimeZone } from '../../lib/time-zone';

export interface EmailVerificationEmail {
  subject: string;
  text: string;
  html: string;
}

const SUBJECT = 'Verify your i-serve email / Verifikasi email i-serve Anda';

const ENGLISH = {
  eyebrow: 'Account verification',
  headline: 'Verify your email.',
  italicAccent: 'One click, then you are in.',
  greeting: (name: string) => `Hello ${name},`,
  intro:
    'A Student account was created with this email address for i-serve. Confirm that the address belongs to you to open your learning workspace.',
  cta: 'Verify email address',
  expiryTitle: 'This link expires in 24 hours',
  expiryBody: (when: string) =>
    `The verification link stops working after 24 hours, on ${when}. Request a new link from the sign-in page if it expires.`,
  unexpectedTitle: 'Did not request this?',
  unexpectedBody:
    'You can ignore this message. Without confirming the link, the account stays unverified and cannot open protected pages. No role or access change happens automatically.',
  ignoreNote:
    'For your safety, never forward this email. The link grants verification only, never a session.',
};

const INDONESIAN = {
  eyebrow: 'Verifikasi akun',
  headline: 'Verifikasi email Anda.',
  italicAccent: 'Satu klik, lalu Anda masuk.',
  greeting: (name: string) => `Halo ${name},`,
  intro:
    'Akun Mahasiswa dibuat dengan alamat email ini untuk i-serve. Konfirmasikan bahwa alamat ini milik Anda untuk membuka ruang kerja pembelajaran.',
  cta: 'Verifikasi alamat email',
  expiryTitle: 'Tautan ini berlaku 24 jam',
  expiryBody: (when: string) =>
    `Tautan verifikasi berhenti berlaku setelah 24 jam, pada ${when}. Minta tautan baru dari halaman masuk jika sudah kedaluwarsa.`,
  unexpectedTitle: 'Tidak merasa meminta ini?',
  unexpectedBody:
    'Anda dapat mengabaikan pesan ini. Tanpa mengonfirmasi tautan, akun tetap belum terverifikasi dan tidak dapat membuka halaman terlindungi. Tidak ada perubahan peran atau akses yang terjadi otomatis.',
  ignoreNote:
    'Demi keamanan, jangan teruskan email ini. Tautan hanya memberikan verifikasi, bukan sesi masuk.',
};

const COLORS = EMAIL_THEME.colors;
const FONTS = EMAIL_THEME.fonts;

function paragraph(body: string, muted = false): string {
  return `<p style="margin: 0 0 14px 0; font-family: ${FONTS.body}; font-size: 15px; line-height: 1.6; color: ${muted ? COLORS.inkMuted : COLORS.inkSoft};">${body}</p>`;
}

function buildEnglishHtml(params: {
  verifyUrl: string;
  name: string;
  when: string;
}): string {
  return [
    renderEditorialHeader({
      eyebrow: ENGLISH.eyebrow,
      headline: ENGLISH.headline,
      italicAccent: ENGLISH.italicAccent,
    }),
    '<div style="height: 22px; font-size: 1px; line-height: 1px;">&nbsp;</div>',
    paragraph(escapeHtml(ENGLISH.greeting(params.name))),
    paragraph(escapeHtml(ENGLISH.intro)),
    renderCtaButton({ href: params.verifyUrl, label: ENGLISH.cta }),
    '<div style="height: 22px; font-size: 1px; line-height: 1px;">&nbsp;</div>',
    renderSupportingBlock({
      eyebrow: 'Expiry',
      title: ENGLISH.expiryTitle,
      body: ENGLISH.expiryBody(params.when),
      tone: 'deep',
    }),
    '<div style="height: 12px; font-size: 1px; line-height: 1px;">&nbsp;</div>',
    renderSupportingBlock({
      eyebrow: 'Security',
      title: ENGLISH.unexpectedTitle,
      body: ENGLISH.unexpectedBody,
      tone: 'paper',
    }),
    '<div style="height: 12px; font-size: 1px; line-height: 1px;">&nbsp;</div>',
    paragraph(escapeHtml(ENGLISH.ignoreNote), true),
  ].join('\n');
}

function buildIndonesianHtml(params: {
  verifyUrl: string;
  name: string;
  when: string;
}): string {
  return [
    renderEditorialHeader({
      eyebrow: INDONESIAN.eyebrow,
      headline: INDONESIAN.headline,
      italicAccent: INDONESIAN.italicAccent,
    }),
    '<div style="height: 22px; font-size: 1px; line-height: 1px;">&nbsp;</div>',
    paragraph(escapeHtml(INDONESIAN.greeting(params.name))),
    paragraph(escapeHtml(INDONESIAN.intro)),
    renderCtaButton({ href: params.verifyUrl, label: INDONESIAN.cta }),
    '<div style="height: 22px; font-size: 1px; line-height: 1px;">&nbsp;</div>',
    renderSupportingBlock({
      eyebrow: 'Kedaluwarsa',
      title: INDONESIAN.expiryTitle,
      body: INDONESIAN.expiryBody(params.when),
      tone: 'deep',
    }),
    '<div style="height: 12px; font-size: 1px; line-height: 1px;">&nbsp;</div>',
    renderSupportingBlock({
      eyebrow: 'Keamanan',
      title: INDONESIAN.unexpectedTitle,
      body: INDONESIAN.unexpectedBody,
      tone: 'paper',
    }),
    '<div style="height: 12px; font-size: 1px; line-height: 1px;">&nbsp;</div>',
    paragraph(escapeHtml(INDONESIAN.ignoreNote), true),
  ].join('\n');
}

/**
 * Builds the bilingual Student verification email.
 *
 * English is presented first and Indonesian second, matching the rest of the
 * transactional mail. The caller supplies the confirmation-page URL; this
 * module never talks to the mail transport.
 */
export function buildEmailVerificationEmail(params: {
  verifyUrl: string;
  expiresAt: Date;
  timeZone?: TimeZone;
}): EmailVerificationEmail {
  const when = formatEmailTimestamp(params.expiresAt, params.timeZone);

  const html = renderEmailDocument({
    title: SUBJECT,
    preheader:
      'Confirm your i-serve email address. / Konfirmasikan alamat email i-serve Anda.',
    lang: 'en',
    brandHeaderHtml: renderBrandHeader(),
    bodyHtml: [
      buildEnglishHtml({ verifyUrl: params.verifyUrl, name: 'there', when }),
      renderLanguageSeparator('Bahasa Indonesia'),
      buildIndonesianHtml({
        verifyUrl: params.verifyUrl,
        name: 'Sahabat i-serve',
        when,
      }),
    ].join('\n'),
    footerHtml: renderEmailFooter(),
  });

  const text = [
    'Verify your i-serve email / Verifikasi email i-serve Anda',
    '',
    'Hello there,',
    '',
    ENGLISH.intro,
    '',
    `Verify email address: ${params.verifyUrl}`,
    '',
    `${ENGLISH.expiryTitle}.`,
    ENGLISH.expiryBody(when),
    '',
    `${ENGLISH.unexpectedTitle} ${ENGLISH.unexpectedBody}`,
    ENGLISH.ignoreNote,
    '',
    '---',
    '',
    'Halo Sahabat i-serve,',
    '',
    INDONESIAN.intro,
    '',
    `Verifikasi alamat email: ${params.verifyUrl}`,
    '',
    `${INDONESIAN.expiryTitle}.`,
    INDONESIAN.expiryBody(when),
    '',
    `${INDONESIAN.unexpectedTitle} ${INDONESIAN.unexpectedBody}`,
    INDONESIAN.ignoreNote,
    '',
    'i-serve · Beyond the Menu · English for Hospitality',
    'Automated transactional email from i-serve. Replies to this message are not monitored. / Email transaksional otomatis dari i-serve. Balasan ke pesan ini tidak dipantau.',
  ].join('\n');

  return { subject: SUBJECT, text, html };
}
