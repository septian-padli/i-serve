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

export interface InvitationEmail {
  subject: string;
  text: string;
  html: string;
}

const SUBJECT =
  'You are invited to join i-serve / Anda diundang bergabung ke i-serve';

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
 * Bilingual (English first, Indonesian second) Lecturer invitation email.
 *
 * The message carries only the single-use invite URL; no other secret or
 * internal identifier is included.
 */
export function buildInvitationEmail(params: {
  inviteUrl: string;
  expiresAt: Date;
  issuerName: string;
}): InvitationEmail {
  const expiryDate = formatEmailTimestamp(params.expiresAt);
  const issuerName = params.issuerName.trim() || 'An i-serve Lecturer';

  const safeIssuer = escapeHtml(issuerName);
  const safeExpiry = escapeHtml(expiryDate);

  const text = [
    'i-serve — Beyond the Menu (English for Hospitality)',
    '',
    'LECTURER INVITATION',
    "You're invited. Join us beyond the menu.",
    'You are invited to join i-serve',
    '',
    `${issuerName} has invited you to join i-serve as a Lecturer.`,
    'i-serve supports Beyond the Menu, a bilingual English for Hospitality speaking-practice platform. Accept this invitation to access the Lecturer workspace for managing learning units, scenarios, and pilot monitoring.',
    '',
    `Accept your invitation: ${params.inviteUrl}`,
    `Invitation expires on: ${expiryDate} (UTC)`,
    '',
    'New to i-serve? Create your Lecturer account directly from the invitation link. No Student registration is required.',
    'Already have an eligible account? Sign in using the invited email address and accept the invitation.',
    '',
    'Security notice: This invitation is personal and single-use. Do not forward this link to anyone. If you were not expecting this invitation, you can safely ignore this email.',
    '',
    '---',
    '',
    'BAHASA INDONESIA — UNDANGAN DOSEN',
    'Anda diundang bergabung ke i-serve',
    '',
    `${issuerName} mengundang Anda untuk bergabung dengan i-serve sebagai Dosen.`,
    'i-serve mendukung Beyond the Menu, platform latihan berbicara Bahasa Inggris untuk perhotelan (English for Hospitality). Terima undangan ini untuk mengakses ruang kerja Dosen dalam mengelola unit pembelajaran, skenario, dan pemantauan pilot.',
    '',
    `Terima undangan Anda: ${params.inviteUrl}`,
    `Undangan berlaku hingga: ${expiryDate} (UTC)`,
    '',
    'Belum memiliki akun i-serve? Buat akun Dosen langsung dari tautan undangan ini. Tidak perlu mendaftar sebagai Mahasiswa terlebih dahulu.',
    'Sudah memiliki akun yang memenuhi syarat? Masuk menggunakan alamat email yang diundang lalu terima undangannya.',
    '',
    'Catatan keamanan: Tautan undangan ini bersifat pribadi dan hanya untuk satu kali pakai. Jangan teruskan tautan ini kepada siapa pun. Jika Anda tidak mengharapkan undangan ini, email ini dapat diabaikan.',
    '',
    '---',
    'i-serve · Beyond the Menu · English for Hospitality',
    'Automated transactional email from i-serve. / Email transaksional otomatis dari i-serve.',
  ].join('\n');

  const englishSection = [
    renderEditorialHeader({
      eyebrow: 'Lecturer invitation',
      headline: "You're invited.",
      italicAccent: 'Join us beyond the menu.',
    }),
    spacerRow(22),
    `<p style="margin: 0 0 12px 0; font-family: ${fonts.body}; font-size: 16px; font-weight: 400; line-height: 1.6; color: ${colors.inkSoft}; overflow-wrap: anywhere; word-break: break-word;"><strong style="color: ${colors.ink}; font-weight: 700;">${safeIssuer}</strong> has invited you to join <strong style="color: ${colors.ink}; font-weight: 700;">i-serve</strong> as a <strong style="color: ${colors.ink}; font-weight: 700;">Lecturer</strong>.</p>`,
    `<p style="margin: 0 0 22px 0; font-family: ${fonts.body}; font-size: 15px; font-weight: 400; line-height: 1.6; color: ${colors.inkSoft};">i-serve supports <em>Beyond the Menu</em>, a bilingual English for Hospitality speaking-practice platform. Accept this invitation to access the Lecturer workspace for managing learning units, scenarios, and pilot monitoring.</p>`,
    renderCtaButton({
      href: params.inviteUrl,
      label: 'Accept your invitation →',
      variant: 'primary',
    }),
    `<p style="margin: 12px 0 0 0; font-family: ${fonts.body}; font-size: 13px; font-weight: 400; line-height: 1.5; color: ${colors.inkMuted};">Invitation expires on: <strong style="color: ${colors.ink}; font-weight: 600;">${safeExpiry} (UTC)</strong></p>`,
    spacerRow(22),
    renderSupportingBlock({
      eyebrow: 'New account',
      title: 'New to i-serve?',
      body: 'Create your Lecturer account directly from the invitation link. No Student registration is required.',
      tone: 'paper',
    }),
    spacerRow(12),
    renderSupportingBlock({
      eyebrow: 'Eligible account',
      title: 'Already have an eligible account?',
      body: 'Sign in using the invited email address and accept the invitation.',
      tone: 'cobalt',
    }),
    spacerRow(16),
    renderSupportingBlock({
      title: 'Security notice',
      body: 'This invitation is personal and single-use. Do not forward this link to anyone. If you were not expecting this invitation, you can safely ignore this email.',
      tone: 'deep',
    }),
  ].join('\n');

  const indonesianSection = [
    `<div lang="id">`,
    `<p style="margin: 0 0 8px 0; font-family: ${fonts.body}; font-size: 11px; font-weight: 700; line-height: 1.3; letter-spacing: 0.1em; text-transform: uppercase; color: ${colors.brandFuchsiaDeep};">Undangan Dosen</p>`,
    `<h2 class="email-h2" style="margin: 0 0 14px 0; font-family: ${fonts.display}; font-size: 24px; font-weight: 700; line-height: 1.2; letter-spacing: -0.015em; color: ${colors.ink};">Anda diundang bergabung ke i-serve.</h2>`,
    `<p style="margin: 0 0 12px 0; font-family: ${fonts.body}; font-size: 16px; font-weight: 400; line-height: 1.6; color: ${colors.inkSoft}; overflow-wrap: anywhere; word-break: break-word;"><strong style="color: ${colors.ink}; font-weight: 700;">${safeIssuer}</strong> mengundang Anda untuk bergabung dengan <strong style="color: ${colors.ink}; font-weight: 700;">i-serve</strong> sebagai <strong style="color: ${colors.ink}; font-weight: 700;">Dosen</strong>.</p>`,
    `<p style="margin: 0 0 22px 0; font-family: ${fonts.body}; font-size: 15px; font-weight: 400; line-height: 1.6; color: ${colors.inkSoft};">i-serve mendukung <em>Beyond the Menu</em>, platform latihan berbicara Bahasa Inggris untuk perhotelan (English for Hospitality). Terima undangan ini untuk mengakses ruang kerja Dosen dalam mengelola unit pembelajaran, skenario, dan pemantauan pilot.</p>`,
    renderCtaButton({
      href: params.inviteUrl,
      label: 'Terima undangan Anda →',
      variant: 'secondary',
    }),
    `<p style="margin: 12px 0 0 0; font-family: ${fonts.body}; font-size: 13px; font-weight: 400; line-height: 1.5; color: ${colors.inkMuted};">Undangan berlaku hingga: <strong style="color: ${colors.ink}; font-weight: 600;">${safeExpiry} (UTC)</strong></p>`,
    spacerRow(22),
    renderSupportingBlock({
      eyebrow: 'Akun baru',
      title: 'Belum memiliki akun i-serve?',
      body: 'Buat akun Dosen langsung dari tautan undangan ini. Tidak perlu mendaftar sebagai Mahasiswa terlebih dahulu.',
      tone: 'paper',
    }),
    spacerRow(12),
    renderSupportingBlock({
      eyebrow: 'Akun memenuhi syarat',
      title: 'Sudah memiliki akun yang memenuhi syarat?',
      body: 'Masuk menggunakan alamat email yang diundang lalu terima undangannya.',
      tone: 'cobalt',
    }),
    spacerRow(16),
    renderSupportingBlock({
      title: 'Catatan keamanan',
      body: 'Tautan undangan ini bersifat pribadi dan hanya untuk satu kali pakai. Jangan teruskan tautan ini kepada siapa pun. Jika Anda tidak mengharapkan undangan ini, email ini dapat diabaikan.',
      tone: 'deep',
    }),
    '</div>',
  ].join('\n');

  const html = renderEmailDocument({
    title: SUBJECT,
    preheader: `${issuerName} has invited you to join i-serve as a Lecturer. / ${issuerName} mengundang Anda bergabung ke i-serve sebagai Dosen.`,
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
