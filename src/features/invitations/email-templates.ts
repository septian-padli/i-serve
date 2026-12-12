export interface InvitationEmail {
  subject: string;
  text: string;
  html: string;
}

const SUBJECT =
  'You are invited to join i-serve / Anda diundang bergabung ke i-serve';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Bilingual (English first, Indonesian second) invitation email.
 *
 * The message carries only the single-use invite URL; no other secret or
 * internal identifier is included.
 */
export function buildInvitationEmail(params: {
  inviteUrl: string;
  expiresAt: Date;
  issuerName: string;
}): InvitationEmail {
  const expiryDate = params.expiresAt.toISOString().slice(0, 10);
  const issuerName = params.issuerName.trim() || 'An i-serve Lecturer';

  const text = [
    'You are invited to join i-serve',
    '',
    `${issuerName} has invited you to join i-serve as a Lecturer.`,
    '',
    `Accept your invitation: ${params.inviteUrl}`,
    `Invitation expires on: ${expiryDate} (UTC)`,
    '',
    'If you were not expecting this invitation, you can ignore this email.',
    'For your security, do not forward this link to anyone.',
    '',
    '---',
    '',
    'Anda diundang bergabung ke i-serve',
    '',
    `${issuerName} mengundang Anda untuk bergabung dengan i-serve sebagai Dosen.`,
    '',
    `Terima undangan Anda: ${params.inviteUrl}`,
    `Undangan berlaku hingga: ${expiryDate} (UTC)`,
    '',
    'Jika Anda tidak mengharapkan undangan ini, email ini dapat diabaikan.',
    'Demi keamanan, jangan teruskan tautan ini kepada siapa pun.',
  ].join('\n');

  const html = [
    '<!doctype html>',
    '<html>',
    '<body style="font-family: Arial, sans-serif; line-height: 1.5; color: #1f2937;">',
    '<h1 style="font-size: 20px;">You are invited to join i-serve</h1>',
    `<p>${escapeHtml(issuerName)} has invited you to join i-serve as a Lecturer.</p>`,
    `<p><a href="${escapeHtml(params.inviteUrl)}">Accept your invitation</a></p>`,
    `<p>Invitation expires on: ${escapeHtml(expiryDate)} (UTC)</p>`,
    '<p>If you were not expecting this invitation, you can ignore this email. For your security, do not forward this link to anyone.</p>',
    '<hr />',
    '<h2 style="font-size: 18px;">Anda diundang bergabung ke i-serve</h2>',
    `<p>${escapeHtml(issuerName)} mengundang Anda untuk bergabung dengan i-serve sebagai Dosen.</p>`,
    `<p><a href="${escapeHtml(params.inviteUrl)}">Terima undangan Anda</a></p>`,
    `<p>Undangan berlaku hingga: ${escapeHtml(expiryDate)} (UTC)</p>`,
    '<p>Jika Anda tidak mengharapkan undangan ini, email ini dapat diabaikan. Demi keamanan, jangan teruskan tautan ini kepada siapa pun.</p>',
    '</body>',
    '</html>',
  ].join('\n');

  return { subject: SUBJECT, text, html };
}
