import { describe, expect, test } from 'bun:test';
import { buildInvitationEmail } from '../../src/features/invitations/email-templates';
import { EMAIL_THEME } from '../../src/infrastructure/email/theme';
import {
  escapeHtml,
  renderBrandHeader,
  renderCtaButton,
  renderEditorialHeader,
  renderEmailDocument,
  renderEmailFooter,
  renderLanguageSeparator,
  renderSupportingBlock,
} from '../../src/infrastructure/email/template';

function decodeBasicEntities(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");
}

function extractAnchorHrefs(html: string): string[] {
  const hrefs: string[] = [];
  const pattern = /href="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    hrefs.push(decodeBasicEntities(match[1]));
  }
  return hrefs;
}

describe('email template primitives', () => {
  test('exposes canonical light-mode palette and email-safe font stacks', () => {
    expect(EMAIL_THEME.colors.paper).toBe('#FAF4E9');
    expect(EMAIL_THEME.colors.paperWhite).toBe('#FFFDF8');
    expect(EMAIL_THEME.colors.paperDeep).toBe('#F2E7D6');
    expect(EMAIL_THEME.colors.ink).toBe('#211730');
    expect(EMAIL_THEME.colors.inkSoft).toBe('#443A52');
    expect(EMAIL_THEME.colors.inkMuted).toBe('#5C5169');
    expect(EMAIL_THEME.colors.brandFuchsia).toBe('#A800B7');
    expect(EMAIL_THEME.colors.brandFuchsiaDeep).toBe('#8A0194');
    expect(EMAIL_THEME.colors.brandFuchsiaWash).toBe('#FBE6F3');
    expect(EMAIL_THEME.colors.brandCobalt).toBe('#193CB8');
    expect(EMAIL_THEME.colors.lavender).toBe('#E9DCFB');
    expect(EMAIL_THEME.fonts.display).toContain('Fraunces');
    expect(EMAIL_THEME.fonts.display).toContain('Georgia');
    expect(EMAIL_THEME.fonts.body).toContain('DM Sans');
    expect(EMAIL_THEME.fonts.body).toContain('Arial');
  });

  test('escapes unsafe characters in helper blocks', () => {
    const header = renderBrandHeader({
      markText: 'iS',
      wordmark: 'i-serve <script>',
      subtitle: 'Beyond "Menu"',
    });
    expect(header).toContain('i-serve &lt;script&gt;');
    expect(header).toContain('Beyond &quot;Menu&quot;');

    const editorial = renderEditorialHeader({
      eyebrow: 'Tag & One',
      headline: "You're <invited>",
      italicAccent: 'Beyond & Menu',
    });
    expect(editorial).toContain('Tag &amp; One');
    expect(editorial).toContain('You&#39;re &lt;invited&gt;');

    const block = renderSupportingBlock({
      eyebrow: 'Note <1>',
      title: 'Title & More',
      body: 'Body "text"',
    });
    expect(block).toContain('Note &lt;1&gt;');
    expect(block).toContain('Title &amp; More');
    expect(block).toContain('Body &quot;text&quot;');

    const cta = renderCtaButton({
      href: 'https://i-serve.example/invite?token=abc&ref=1',
      label: 'Open >',
    });
    expect(cta).toContain(
      'href="https://i-serve.example/invite?token=abc&amp;ref=1"',
    );
    expect(cta).toContain('Open &gt;');

    const doc = renderEmailDocument({
      title: 'Doc <Title>',
      preheader: 'Preview & copy',
      brandHeaderHtml: renderBrandHeader(),
      bodyHtml: renderLanguageSeparator('ID & EN'),
      footerHtml: renderEmailFooter(),
    });
    expect(doc).toContain('<title>Doc &lt;Title&gt;</title>');
    expect(doc).toContain('Preview &amp; copy');
    expect(doc).toContain('ID &amp; EN');
    expect(escapeHtml(`a&b<c>d"e'f`)).toBe('a&amp;b&lt;c&gt;d&quot;e&#39;f');
  });
});

describe('buildInvitationEmail presentation and safety', () => {
  const sampleUrl = 'https://i-serve.example/invite?token=synthetic-token-123';
  const sampleExpiry = new Date('2026-12-20T14:30:00.000Z');

  test('renders light-mode warm minimal editorial HTML without external assets or scripts', () => {
    const email = buildInvitationEmail({
      inviteUrl: sampleUrl,
      expiresAt: sampleExpiry,
      issuerName: 'Dr. Clara Wijaya',
    });

    expect(email.html).toContain(
      '<meta name="color-scheme" content="light" />',
    );
    expect(email.html).toContain(
      '<meta name="supported-color-schemes" content="light" />',
    );
    expect(email.html).toContain('role="presentation"');
    expect(email.html).toContain('max-width: 600px');
    expect(email.html).toContain(EMAIL_THEME.colors.paper);
    expect(email.html).toContain(EMAIL_THEME.colors.paperWhite);
    expect(email.html).toContain(EMAIL_THEME.colors.paperDeep);
    expect(email.html).toContain(EMAIL_THEME.colors.brandFuchsia);
    expect(email.html).toContain(EMAIL_THEME.colors.brandFuchsiaWash);
    expect(email.html).toContain(EMAIL_THEME.colors.brandCobalt);
    expect(email.html).toContain(EMAIL_THEME.colors.lavender);

    // HTML-only resilience: no scripts, images, inline SVGs, or remote font requests.
    expect(email.html.toLowerCase()).not.toContain('<script');
    expect(email.html.toLowerCase()).not.toContain('<img');
    expect(email.html.toLowerCase()).not.toContain('<svg');
    expect(email.html.toLowerCase()).not.toContain('fonts.googleapis');
    expect(email.html.toLowerCase()).not.toContain('@font-face');
  });

  test('includes complete bilingual EN-first and ID-second content with matching CTAs', () => {
    const email = buildInvitationEmail({
      inviteUrl: sampleUrl,
      expiresAt: sampleExpiry,
      issuerName: 'Dr. Clara Wijaya',
    });

    // Brand header and editorial header
    expect(email.html).toContain('>iS<');
    expect(email.html).toContain('i-serve');
    expect(email.html).toContain('Beyond the Menu');
    expect(email.html).toContain('Lecturer invitation');
    expect(email.html).toContain('You&#39;re invited.');
    expect(email.html).toContain('Join us beyond the menu.');

    // English before Indonesian
    const enIndex = email.html.indexOf('Accept your invitation →');
    const idIndex = email.html.indexOf('Terima undangan Anda →');
    expect(enIndex).toBeGreaterThan(-1);
    expect(idIndex).toBeGreaterThan(enIndex);

    // Both CTAs point to the exact same invitation URL
    const hrefs = extractAnchorHrefs(email.html);
    expect(hrefs).toEqual([sampleUrl, sampleUrl]);

    // Dynamic UTC expiry and onboarding rules in both languages
    expect(email.html).toContain('20-12-2026 14:30 (UTC)');
    expect(email.html).toContain('New to i-serve?');
    expect(email.html).toContain('Already have an eligible account?');
    expect(email.html).toContain('Belum memiliki akun i-serve?');
    expect(email.html).toContain('Sudah memiliki akun yang memenuhi syarat?');

    // Security notices in both languages
    expect(email.html.toLowerCase()).toContain('do not forward');
    expect(email.html.toLowerCase()).toContain('single-use');
    expect(email.html.toLowerCase()).toContain('jangan teruskan');
    expect(email.html.toLowerCase()).toContain('satu kali pakai');

    // Minimal footer
    expect(email.html).toContain('English for Hospitality');
    expect(email.html).toContain('Automated transactional email from i-serve');

    // Plain-text fallback matches essential details
    expect(email.text).toContain('Dr. Clara Wijaya');
    expect(email.text).toContain(sampleUrl);
    expect(email.text).toContain('20-12-2026 14:30 (UTC)');
    expect(email.text).toContain('Accept your invitation:');
    expect(email.text).toContain('Terima undangan Anda:');
    expect(email.text).toContain('Already have an eligible account?');
    expect(email.text).toContain('Sudah memiliki akun yang memenuhi syarat?');
  });

  test('escapes malicious issuer names, preserves query-bearing URLs, and handles long/blank issuers', () => {
    const queryUrl =
      'https://i-serve.example/invite?token=abc_123&next=%2Fadmin';
    const xssIssuer = '<img src=x onerror="alert(1)"> & Co.';
    const escaped = buildInvitationEmail({
      inviteUrl: queryUrl,
      expiresAt: sampleExpiry,
      issuerName: xssIssuer,
    });

    expect(escaped.html).not.toContain('<img src=x');
    expect(escaped.html).toContain(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; Co.',
    );
    expect(extractAnchorHrefs(escaped.html)).toEqual([queryUrl, queryUrl]);

    const blankIssuer = buildInvitationEmail({
      inviteUrl: sampleUrl,
      expiresAt: sampleExpiry,
      issuerName: '   ',
    });
    expect(blankIssuer.html).toContain('An i-serve Lecturer');
    expect(blankIssuer.text).toContain('An i-serve Lecturer');

    const longIssuer =
      'Prof. Dr. Alexandra Magdalena Kusumawardhani-Wijayakusuma, S.Pd., M.Hum.';
    const longEmail = buildInvitationEmail({
      inviteUrl: sampleUrl,
      expiresAt: sampleExpiry,
      issuerName: longIssuer,
    });
    expect(longEmail.html).toContain('overflow-wrap: anywhere');
    expect(longEmail.html).toContain(escapeHtml(longIssuer));
  });
});
