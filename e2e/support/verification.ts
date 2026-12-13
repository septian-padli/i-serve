import type { Page } from '@playwright/test';
import { SignJWT } from 'jose';
import { findAuthUserId } from './db';

const DEFAULT_EXPIRES_IN_SECONDS = 60 * 60 * 24;

function verificationSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error('BETTER_AUTH_SECRET is required for verification tokens');
  }
  return secret;
}

/**
 * Mints the same JWT Better Auth issues from `createEmailVerificationToken`:
 * HS256, `{ email, userId }`, `iat` now and `exp` now plus the configured
 * expiry. The application verifies it through the real endpoint, so the
 * subject stays unverified until the confirmation link is followed.
 */
export async function mintVerificationToken(
  email: string,
  userId: string,
  options: { expiresInSeconds?: number } = {},
): Promise<string> {
  const issuedAt = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: email.toLowerCase(), userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(issuedAt)
    .setExpirationTime(
      issuedAt + (options.expiresInSeconds ?? DEFAULT_EXPIRES_IN_SECONDS),
    )
    .sign(new TextEncoder().encode(verificationSecret()));
}

/** Reads the Better Auth user id for an address created through the UI. */
export async function requireAuthUserId(email: string): Promise<string> {
  const userId = await findAuthUserId(email);
  if (!userId) {
    throw new Error(`No e2e auth user exists for ${email}`);
  }
  return userId;
}

/**
 * Opens the confirmation page. Rendering it must never verify the account; the
 * confirmation link inside the panel performs the verification.
 */
export async function openVerifyEmail(
  page: Page,
  token: string,
  locale: 'en' | 'id' = 'en',
): Promise<void> {
  await page.goto(
    `/verify-email?locale=${locale}&token=${encodeURIComponent(token)}`,
  );
}
