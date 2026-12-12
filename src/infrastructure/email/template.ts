import { EMAIL_THEME } from './theme';

const { colors, fonts, layout, radii } = EMAIL_THEME;

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface EmailDocumentOptions {
  title: string;
  preheader?: string;
  lang?: string;
  brandHeaderHtml?: string;
  bodyHtml: string;
  footerHtml?: string;
}

export interface BrandHeaderOptions {
  markText?: string;
  wordmark?: string;
  subtitle?: string;
}

export interface EditorialHeaderOptions {
  eyebrow?: string;
  headline: string;
  italicAccent?: string;
}

export interface CtaButtonOptions {
  href: string;
  label: string;
  variant?: 'primary' | 'secondary';
}

export interface SupportingBlockOptions {
  eyebrow?: string;
  title: string;
  body: string;
  tone?: 'paper' | 'deep' | 'cobalt';
}

export interface EmailFooterOptions {
  brandLine?: string;
  notice?: string;
}

/**
 * Renders the HTML-only i-serve brand lockup so identity stays legible even
 * when an email client blocks external images.
 */
export function renderBrandHeader(options: BrandHeaderOptions = {}): string {
  const markText = options.markText ?? 'iS';
  const wordmark = options.wordmark ?? 'i-serve';
  const subtitle = options.subtitle ?? 'Beyond the Menu';

  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '  <tr>',
    `    <td class="email-card-pad" style="padding: 24px 32px 20px 32px; border-bottom: 1px solid ${colors.border}; background-color: ${colors.paperWhite}; border-top-left-radius: ${radii.card}; border-top-right-radius: ${radii.card};">`,
    '      <table role="presentation" cellpadding="0" cellspacing="0" border="0">',
    '        <tr>',
    '          <td valign="middle" style="padding-right: 12px;">',
    `            <table role="presentation" cellpadding="0" cellspacing="0" border="0">`,
    '              <tr>',
    `                <td width="36" height="36" align="center" valign="middle" bgcolor="${colors.brandFuchsia}" style="width: 36px; height: 36px; background-color: ${colors.brandFuchsia}; border-radius: ${radii.badge}; font-family: ${fonts.body}; font-size: 14px; font-weight: 700; line-height: 36px; letter-spacing: -0.02em; color: ${colors.white}; text-align: center;">${escapeHtml(markText)}</td>`,
    '              </tr>',
    '            </table>',
    '          </td>',
    '          <td valign="middle">',
    `            <div style="font-family: ${fonts.body}; font-size: 16px; font-weight: 700; line-height: 1.2; letter-spacing: -0.01em; color: ${colors.ink};">${escapeHtml(wordmark)}</div>`,
    `            <div style="font-family: ${fonts.body}; font-size: 12px; font-weight: 500; line-height: 1.3; color: ${colors.inkMuted}; margin-top: 2px;">${escapeHtml(subtitle)}</div>`,
    '          </td>',
    '        </tr>',
    '      </table>',
    '    </td>',
    '  </tr>',
    '</table>',
  ].join('\n');
}

/**
 * Renders the warm-minimal fuchsia-wash editorial header band.
 */
export function renderEditorialHeader(options: EditorialHeaderOptions): string {
  const eyebrowHtml = options.eyebrow
    ? `<p style="margin: 0 0 10px 0; font-family: ${fonts.body}; font-size: 11px; font-weight: 700; line-height: 1.3; letter-spacing: 0.1em; text-transform: uppercase; color: ${colors.brandFuchsiaDeep};">${escapeHtml(options.eyebrow)}</p>`
    : '';
  const italicHtml = options.italicAccent
    ? `<p style="margin: 6px 0 0 0; font-family: ${fonts.display}; font-size: 20px; font-style: italic; font-weight: 600; line-height: 1.3; color: ${colors.brandFuchsiaDeep};">${escapeHtml(options.italicAccent)}</p>`
    : '';

  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '  <tr>',
    `    <td class="email-hero-pad" bgcolor="${colors.brandFuchsiaWash}" style="background-color: ${colors.brandFuchsiaWash}; border: 1px solid ${colors.borderFuchsia}; border-radius: ${radii.panel}; padding: 26px 28px;">`,
    `      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 14px;">`,
    '        <tr>',
    `          <td width="36" height="4" bgcolor="${colors.brandFuchsia}" style="width: 36px; height: 4px; background-color: ${colors.brandFuchsia}; border-radius: ${radii.pill}; font-size: 1px; line-height: 1px;">&nbsp;</td>`,
    `          <td width="6" style="width: 6px; font-size: 1px; line-height: 1px;">&nbsp;</td>`,
    `          <td width="16" height="4" bgcolor="${colors.lavender}" style="width: 16px; height: 4px; background-color: ${colors.lavender}; border-radius: ${radii.pill}; font-size: 1px; line-height: 1px;">&nbsp;</td>`,
    '        </tr>',
    '      </table>',
    `      ${eyebrowHtml}`,
    `      <h1 class="email-h1" style="margin: 0; font-family: ${fonts.display}; font-size: 32px; font-weight: 700; line-height: 1.12; letter-spacing: -0.02em; color: ${colors.ink};">${escapeHtml(options.headline)}</h1>`,
    `      ${italicHtml}`,
    '    </td>',
    '  </tr>',
    '</table>',
  ].join('\n');
}

/**
 * Renders an anchor-based pill CTA button compatible with Gmail, Apple Mail,
 * and Outlook without relying on CSS Flexbox or scripts.
 */
export function renderCtaButton(options: CtaButtonOptions): string {
  const isSecondary = options.variant === 'secondary';
  const background = isSecondary ? colors.paperWhite : colors.brandFuchsia;
  const textColor = isSecondary ? colors.brandFuchsiaDeep : colors.white;
  const borderColor = colors.brandFuchsia;
  const borderWidth = isSecondary ? '2px' : '1px';
  const padding = isSecondary ? '12px 26px' : '14px 28px';

  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="email-cta-table">',
    '  <tr>',
    `    <td align="center" bgcolor="${background}" style="background-color: ${background}; border-radius: ${radii.pill};">`,
    `      <a href="${escapeHtml(options.href)}" target="_blank" rel="noopener noreferrer" class="email-cta-link" style="display: inline-block; background-color: ${background}; border: ${borderWidth} solid ${borderColor}; border-radius: ${radii.pill}; color: ${textColor}; font-family: ${fonts.body}; font-size: 15px; font-weight: 700; line-height: 1.25; text-decoration: none; padding: ${padding};">${escapeHtml(options.label)}</a>`,
    '    </td>',
    '  </tr>',
    '</table>',
  ].join('\n');
}

/**
 * Renders a compact supporting information card (onboarding instructions or
 * security notices) on a warm paper or paper-deep surface.
 */
export function renderSupportingBlock(options: SupportingBlockOptions): string {
  const tone = options.tone ?? 'paper';
  const bg = tone === 'deep' ? colors.paperDeep : colors.paper;
  const border = tone === 'deep' ? colors.borderDeep : colors.border;
  const eyebrowColor =
    tone === 'cobalt' ? colors.brandCobalt : colors.brandFuchsiaDeep;
  const eyebrowBg =
    tone === 'cobalt' ? colors.brandCobaltWash : colors.brandFuchsiaWash;

  const eyebrowHtml = options.eyebrow
    ? `<p style="margin: 0 0 8px 0;"><span style="display: inline-block; background-color: ${eyebrowBg}; color: ${eyebrowColor}; font-family: ${fonts.body}; font-size: 10px; font-weight: 700; line-height: 1.2; letter-spacing: 0.08em; text-transform: uppercase; padding: 3px 9px; border-radius: ${radii.pill};">${escapeHtml(options.eyebrow)}</span></p>`
    : '';

  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '  <tr>',
    `    <td bgcolor="${bg}" style="background-color: ${bg}; border: 1px solid ${border}; border-radius: ${radii.callout}; padding: 16px 20px;">`,
    `      ${eyebrowHtml}`,
    `      <p style="margin: 0 0 4px 0; font-family: ${fonts.body}; font-size: 14px; font-weight: 700; line-height: 1.4; color: ${colors.ink};">${escapeHtml(options.title)}</p>`,
    `      <p style="margin: 0; font-family: ${fonts.body}; font-size: 14px; font-weight: 400; line-height: 1.55; color: ${colors.inkSoft};">${escapeHtml(options.body)}</p>`,
    '    </td>',
    '  </tr>',
    '</table>',
  ].join('\n');
}

/**
 * Renders a clean horizontal rule with a compact language label to separate
 * bilingual sections without repeating the full decorative header.
 */
export function renderLanguageSeparator(label: string): string {
  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '  <tr>',
    '    <td style="padding: 28px 0 22px 0;">',
    '      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '        <tr>',
    `          <td style="border-top: 1px solid ${colors.border}; font-size: 1px; line-height: 1px;">&nbsp;</td>`,
    '        </tr>',
    '        <tr>',
    '          <td style="padding-top: 18px;">',
    `            <span style="display: inline-block; background-color: ${colors.paperDeep}; border: 1px solid ${colors.borderDeep}; border-radius: ${radii.pill}; padding: 4px 11px; font-family: ${fonts.body}; font-size: 11px; font-weight: 700; line-height: 1.2; letter-spacing: 0.08em; text-transform: uppercase; color: ${colors.inkMuted};">${escapeHtml(label)}</span>`,
    '          </td>',
    '        </tr>',
    '      </table>',
    '    </td>',
    '  </tr>',
    '</table>',
  ].join('\n');
}

/**
 * Renders the minimal brand and automated-delivery footer on the warm paper
 * canvas below the main surface.
 */
export function renderEmailFooter(options: EmailFooterOptions = {}): string {
  const brandLine =
    options.brandLine ?? 'i-serve · Beyond the Menu · English for Hospitality';
  const notice =
    options.notice ??
    'Automated transactional email from i-serve. Replies to this message are not monitored. / Email transaksional otomatis dari i-serve. Balasan ke pesan ini tidak dipantau.';

  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '  <tr>',
    '    <td align="center" style="padding: 20px 16px 8px 16px; text-align: center;">',
    `      <p style="margin: 0 0 6px 0; font-family: ${fonts.body}; font-size: 12px; font-weight: 700; line-height: 1.4; color: ${colors.ink};">${escapeHtml(brandLine)}</p>`,
    `      <p style="margin: 0; font-family: ${fonts.body}; font-size: 12px; font-weight: 400; line-height: 1.5; color: ${colors.inkMuted};">${escapeHtml(notice)}</p>`,
    '    </td>',
    '  </tr>',
    '</table>',
  ].join('\n');
}

/**
 * Wraps transactional email content in a light-mode, 600px centered document
 * with email-safe typography, table geometry, and progressive mobile polish.
 */
export function renderEmailDocument(options: EmailDocumentOptions): string {
  const lang = options.lang ?? 'en';
  const preheaderHtml = options.preheader
    ? `<div style="display: none; max-height: 0; overflow: hidden; mso-hide: all; opacity: 0; font-size: 1px; line-height: 1px; color: ${colors.paper};">${escapeHtml(options.preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>`
    : '';

  return [
    '<!doctype html>',
    `<html lang="${escapeHtml(lang)}" xmlns="http://www.w3.org/1999/xhtml">`,
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '  <meta http-equiv="X-UA-Compatible" content="IE=edge" />',
    '  <meta name="x-apple-disable-message-reformatting" />',
    '  <meta name="color-scheme" content="light" />',
    '  <meta name="supported-color-schemes" content="light" />',
    `  <title>${escapeHtml(options.title)}</title>`,
    '  <style>',
    '    :root { color-scheme: light; supported-color-schemes: light; }',
    '    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }',
    '    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }',
    '    @media only screen and (max-width: 620px) {',
    '      .email-outer { padding: 16px 10px !important; }',
    '      .email-card-pad { padding-left: 20px !important; padding-right: 20px !important; }',
    '      .email-hero-pad { padding: 22px 20px !important; }',
    '      .email-h1 { font-size: 28px !important; line-height: 1.15 !important; }',
    '      .email-h2 { font-size: 22px !important; line-height: 1.2 !important; }',
    '      .email-cta-table { width: 100% !important; }',
    '      .email-cta-link { display: block !important; text-align: center !important; padding-left: 20px !important; padding-right: 20px !important; }',
    '    }',
    '  </style>',
    '</head>',
    `<body style="margin: 0; padding: 0; background-color: ${colors.paper}; color: ${colors.ink}; font-family: ${fonts.body};">`,
    `  ${preheaderHtml}`,
    `  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${colors.paper}" style="background-color: ${colors.paper};">`,
    '    <tr>',
    '      <td align="center" class="email-outer" style="padding: 32px 16px;">',
    `        <!--[if (gte mso 9)|(IE)]><table role="presentation" width="${layout.maxWidthPx}" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->`,
    `        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width: ${layout.maxWidthPx}px; margin: 0 auto;">`,
    '          <tr>',
    `            <td bgcolor="${colors.paperWhite}" style="background-color: ${colors.paperWhite}; border: 1px solid ${colors.border}; border-radius: ${radii.card};">`,
    options.brandHeaderHtml ?? '',
    '              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '                <tr>',
    '                  <td class="email-card-pad" style="padding: 24px 32px 32px 32px;">',
    options.bodyHtml,
    '                  </td>',
    '                </tr>',
    '              </table>',
    '            </td>',
    '          </tr>',
    options.footerHtml
      ? `          <tr><td>${options.footerHtml}</td></tr>`
      : '',
    '        </table>',
    '        <!--[if (gte mso 9)|(IE)]></td></tr></table><![endif]-->',
    '      </td>',
    '    </tr>',
    '  </table>',
    '</body>',
    '</html>',
  ]
    .filter(Boolean)
    .join('\n');
}
