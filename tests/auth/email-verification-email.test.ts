import { describe, expect, test } from 'bun:test';
import { buildEmailVerificationEmail } from '../../src/features/email-verification/email-template';
import { buildEmailVerificationUrl } from '../../src/features/email-verification/mailer';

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

const expiresAt = new Date('2026-12-14T09:30:00.000Z');

describe('email verification message', () => {
  test('builds the verification URL against the confirmation page', () => {
    const url = buildEmailVerificationUrl({
      appBaseUrl: 'https://iserve.example.test/',
      locale: 'id',
      token: 'a.b/c+d',
    });
    expect(url).toBe(
      'https://iserve.example.test/verify-email?locale=id&token=a.b%2Fc%2Bd',
    );
    expect(url).not.toContain('/api/auth');
  });

  test('carries the bilingual subject, headlines and calls to action', () => {
    const message = buildEmailVerificationEmail({
      verifyUrl: 'https://iserve.example.test/verify-email?token=abc',
      expiresAt,
    });
    expect(message.subject).toBe(
      'Verify your i-serve email / Verifikasi email i-serve Anda',
    );
    expect(message.html).toContain('Verify your email.');
    expect(message.html).toContain('Verifikasi email Anda.');
    expect(message.html).toContain('Verify email address');
    expect(message.html).toContain('Verifikasi alamat email');
    expect(message.text).toContain('Hello there,');
    expect(message.text).toContain('Halo Sahabat i-serve,');
  });

  test('states the 24-hour expiry in both languages', () => {
    const message = buildEmailVerificationEmail({
      verifyUrl: 'https://iserve.example.test/verify-email?token=abc',
      expiresAt,
    });
    expect(message.html).toContain('This link expires in 24 hours');
    expect(message.html).toContain('berlaku 24 jam');
    expect(message.text).toContain('This link expires in 24 hours.');
    expect(message.text).toContain('Tautan ini berlaku 24 jam.');
    expect(message.text).toContain('14-12-2026 17:30 WITA');
  });

  test('keeps a complete plain-text fallback with the verification link', () => {
    const verifyUrl =
      'https://iserve.example.test/verify-email?locale=en&token=abc';
    const message = buildEmailVerificationEmail({ verifyUrl, expiresAt });
    expect(message.text).toContain(`Verify email address: ${verifyUrl}`);
    expect(message.text).toContain(`Verifikasi alamat email: ${verifyUrl}`);
    expect(message.text).not.toContain('<');
    // The unexpected-request notice is present in both languages.
    expect(message.text).toContain('Did not request this?');
    expect(message.text).toContain('Tidak merasa meminta ini?');
  });

  test('escapes the verification URL in href attributes', () => {
    const verifyUrl =
      'https://iserve.example.test/verify-email?token=%22%3E%3Cscript%3E';
    const message = buildEmailVerificationEmail({ verifyUrl, expiresAt });
    expect(message.html).not.toContain('<script');
    const hrefs = extractAnchorHrefs(message.html);
    expect(hrefs).toContain(verifyUrl);
  });

  test('references no external images, fonts, scripts or tracking pixels', () => {
    const message = buildEmailVerificationEmail({
      verifyUrl: 'https://iserve.example.test/verify-email?token=abc',
      expiresAt,
    });
    expect(message.html).not.toContain('<script');
    expect(message.html).not.toContain('<img');
    expect(message.html).not.toContain('@import');
    expect(message.html).not.toContain('url(');
    expect(message.html).not.toContain('background-image');
    const externalHrefs = extractAnchorHrefs(message.html).filter(
      (href) => !href.startsWith('https://iserve.example.test/verify-email'),
    );
    expect(externalHrefs).toEqual([]);
  });
});
