import { describe, expect, test } from 'bun:test';
import {
  buildPasswordResetEmail,
  type PasswordResetEmail,
} from '../../src/features/password-recovery/email-template';
import { buildPasswordResetUrl } from '../../src/features/password-recovery/mailer';
import { EMAIL_THEME } from '../../src/infrastructure/email/theme';

const RESET_URL =
  'https://i-serve.example/reset-password?locale=en&token=abc123';
const EXPIRES_AT = new Date('2026-01-02T03:04:05.000Z');

function buildEmail(
  overrides: { resetUrl?: string; expiresAt?: Date } = {},
): PasswordResetEmail {
  return buildPasswordResetEmail({
    resetUrl: overrides.resetUrl ?? RESET_URL,
    expiresAt: overrides.expiresAt ?? EXPIRES_AT,
  });
}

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
    hrefs.push(match[1]);
  }
  return hrefs;
}

describe('password reset email template', () => {
  test('subject is bilingual', () => {
    const email = buildEmail();

    expect(email.subject).toBe(
      'Reset your i-serve password / Atur ulang kata sandi i-serve',
    );
    expect(email.subject).toContain('Reset your i-serve password');
    expect(email.subject).toContain('Atur ulang kata sandi i-serve');
  });

  test('plain-text fallback carries both languages, expiry, CTAs, and security notice', () => {
    const { text } = buildEmail();

    expect(text).toContain('Reset your password.');
    expect(text).toContain('Atur ulang kata sandi Anda.');
    expect(text).toContain('This link expires in 30 minutes.');
    expect(text).toContain('Tautan ini berlaku selama 30 menit.');
    expect(text).toContain('Reset password');
    expect(text).toContain('Atur ulang kata sandi');
    expect(text).toContain(
      'If you did not request this, ignore the email; your password is unchanged.',
    );
    expect(text).toContain(
      'Jika Anda tidak meminta ini, abaikan email ini; kata sandi Anda tidak berubah.',
    );
    expect(text).toContain(RESET_URL);
    expect(text).toContain(EXPIRES_AT.toISOString());
  });

  test('HTML has both language sections, fuchsia CTAs, and no remote resources', () => {
    const { html } = buildEmail();
    const lowerCased = html.toLowerCase();
    const hrefs = extractAnchorHrefs(html);

    expect(html).toContain('lang="en"');
    expect(html).toContain('lang="id"');
    expect(html).toContain('Reset your password.');
    expect(html).toContain('Atur ulang kata sandi Anda.');
    expect(html).toContain('Reset password');
    expect(html).toContain('Atur ulang kata sandi');
    expect(html).toContain('This link expires in 30 minutes.');
    expect(html).toContain('Tautan ini berlaku selama 30 menit.');
    expect(html).toContain(EMAIL_THEME.colors.brandFuchsia);
    expect(hrefs).toHaveLength(2);
    for (const href of hrefs) {
      expect(decodeBasicEntities(href)).toBe(RESET_URL);
    }
    expect(lowerCased).not.toContain('<img');
    expect(lowerCased).not.toContain('<script');
    expect(lowerCased).not.toContain('@import');
    expect(lowerCased).not.toContain('url(');
  });

  test('HTML escapes the reset URL and ampersands in the href', () => {
    const unsafeUrl =
      'https://i-serve.example/reset-password?locale=en&token=abc"><script>alert(1)</script>';
    const { html } = buildEmail({ resetUrl: unsafeUrl });
    const rawHrefs = extractAnchorHrefs(html);

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(rawHrefs).toHaveLength(2);
    for (const href of rawHrefs) {
      expect(href).toContain('&amp;');
      expect(href).toContain('&quot;');
      expect(decodeBasicEntities(href)).toBe(unsafeUrl);
    }
  });

  test('carries the token only inside the reset link', () => {
    const token = 'super-secret-token-value';
    const resetUrl = `https://i-serve.example/reset-password?locale=en&token=${token}`;
    const { text, html } = buildEmail({ resetUrl });

    expect(text.toLowerCase()).not.toContain('password=');
    expect(html.toLowerCase()).not.toContain('password=');
    // Two plain-text links (English and Indonesian) and two CTA anchors.
    expect(text.split(token)).toHaveLength(3);
    expect(html.split(token)).toHaveLength(3);
  });
});

describe('buildPasswordResetUrl', () => {
  test('builds the reset path with locale and encoded token', () => {
    const url = buildPasswordResetUrl({
      appBaseUrl: 'https://i-serve.example',
      locale: 'id',
      token: 'a+b/c=',
    });

    expect(url).toBe(
      'https://i-serve.example/reset-password?locale=id&token=a%2Bb%2Fc%3D',
    );
  });

  test('removes trailing slashes from the app base URL', () => {
    const url = buildPasswordResetUrl({
      appBaseUrl: 'https://i-serve.example///',
      locale: 'en',
      token: 'abc123',
    });

    expect(url).toBe(
      'https://i-serve.example/reset-password?locale=en&token=abc123',
    );
  });
});
