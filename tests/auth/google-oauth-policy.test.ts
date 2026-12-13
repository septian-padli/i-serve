import { describe, expect, test } from 'bun:test';
import {
  GOOGLE_OAUTH_REAUTH_MAX_AGE_SECONDS,
  googleOAuthCallbackUrl,
  isAuthoritativeGoogleEmail,
} from '../../src/infrastructure/auth/google-identity';
import {
  resolveGoogleOAuthConfig,
  type ServerEnvironment,
} from '../../src/infrastructure/config/env';

/** Minimal environment shape; the resolver reads only the Google pair. */
function environment(
  overrides: Partial<ServerEnvironment> = {},
): ServerEnvironment {
  return {
    GOOGLE_CLIENT_ID: '',
    GOOGLE_CLIENT_SECRET: '',
    ...overrides,
  } as ServerEnvironment;
}

describe('isAuthoritativeGoogleEmail', () => {
  test('Google-owned mailboxes are authoritative without a hosted domain', () => {
    expect(isAuthoritativeGoogleEmail('student@gmail.com', null)).toBe(true);
    expect(isAuthoritativeGoogleEmail('student@googlemail.com', '')).toBe(true);
  });

  test('a Workspace hosted-domain claim is authoritative for any domain', () => {
    expect(
      isAuthoritativeGoogleEmail('dosen@university.ac.id', 'university.ac.id'),
    ).toBe(true);
    expect(
      isAuthoritativeGoogleEmail('staff@example.org', 'university.ac.id'),
    ).toBe(true);
  });

  test('a third-party domain without a hosted-domain claim is not authoritative', () => {
    expect(isAuthoritativeGoogleEmail('user@example.com', null)).toBe(false);
    expect(isAuthoritativeGoogleEmail('user@example.com', undefined)).toBe(
      false,
    );
    expect(isAuthoritativeGoogleEmail('user@example.com', '   ')).toBe(false);
  });

  test('invalid and empty addresses are never authoritative', () => {
    expect(isAuthoritativeGoogleEmail('', null)).toBe(false);
    expect(isAuthoritativeGoogleEmail('   ', null)).toBe(false);
    expect(isAuthoritativeGoogleEmail('no-at-sign', 'example.com')).toBe(false);
    expect(isAuthoritativeGoogleEmail('@gmail.com', null)).toBe(false);
    expect(isAuthoritativeGoogleEmail('trailing@gmail.com@', null)).toBe(false);
  });

  test('an empty hosted-domain claim is ignored and falls back to the domain', () => {
    expect(isAuthoritativeGoogleEmail('user@gmail.com', '')).toBe(true);
    expect(isAuthoritativeGoogleEmail('user@example.com', '')).toBe(false);
  });

  test('matching is case-insensitive and trims both inputs', () => {
    expect(isAuthoritativeGoogleEmail('  USER@GMAIL.COM ', null)).toBe(true);
    expect(
      isAuthoritativeGoogleEmail('User@Example.com', '  EXAMPLE.COM '),
    ).toBe(true);
  });
});

describe('googleOAuthCallbackUrl', () => {
  test('joins the provider callback without a double slash', () => {
    for (const base of [
      'http://localhost:3000',
      'http://localhost:3000/',
      'https://i-serve.example',
      'https://i-serve.example/',
    ]) {
      const callback = googleOAuthCallbackUrl(base);
      expect(callback).not.toContain('//api');
      expect(new URL(callback).pathname).toBe('/api/auth/callback/google');
    }
  });

  test('resolves against the origin and preserves it', () => {
    expect(googleOAuthCallbackUrl('https://i-serve.example/')).toBe(
      'https://i-serve.example/api/auth/callback/google',
    );
    expect(googleOAuthCallbackUrl('http://localhost:3000')).toBe(
      'http://localhost:3000/api/auth/callback/google',
    );
  });
});

describe('GOOGLE_OAUTH_REAUTH_MAX_AGE_SECONDS', () => {
  test('a Google-only reauthentication window is 300 seconds', () => {
    expect(GOOGLE_OAUTH_REAUTH_MAX_AGE_SECONDS).toBe(300);
  });
});

describe('resolveGoogleOAuthConfig', () => {
  test('returns null when neither value is configured', () => {
    expect(resolveGoogleOAuthConfig(environment())).toBeNull();
  });

  test('returns the pair when both values are configured', () => {
    const config = resolveGoogleOAuthConfig(
      environment({
        GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
        GOOGLE_CLIENT_SECRET: 'client-secret-value',
      }),
    );
    expect(config).toEqual({
      clientId: 'client-id.apps.googleusercontent.com',
      clientSecret: 'client-secret-value',
    });
  });

  test('throws for a client id without a secret', () => {
    expect(() =>
      resolveGoogleOAuthConfig(
        environment({ GOOGLE_CLIENT_ID: 'client-id-only' }),
      ),
    ).toThrow(/Incomplete Google OAuth configuration/);
  });

  test('throws for a secret without a client id and never echoes the secret', () => {
    const secret = 'super-secret-value-do-not-leak';
    let message = '';
    try {
      resolveGoogleOAuthConfig(environment({ GOOGLE_CLIENT_SECRET: secret }));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/Incomplete Google OAuth configuration/);
    expect(message).not.toContain(secret);
  });
});
