import { afterEach, describe, expect, test } from 'bun:test';
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import nextConfig from '../../../next.config';

const originalNodeEnv = process.env.NODE_ENV;
const originalAuthUrl = process.env.BETTER_AUTH_URL;

afterEach(() => {
  if (originalNodeEnv === undefined) {
    delete (process.env as Record<string, string | undefined>).NODE_ENV;
  } else Object.assign(process.env, { NODE_ENV: originalNodeEnv });
  if (originalAuthUrl === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = originalAuthUrl;
});

async function route(url: string, authUrl: string, mode = 'development') {
  Object.assign(process.env, { NODE_ENV: mode, BETTER_AUTH_URL: authUrl });
  return unstable_getResponseFromNextConfig({ url, nextConfig });
}

describe('development loopback entry points', () => {
  for (const [canonical, alias] of [
    ['127.0.0.1', 'localhost'],
    ['localhost', '127.0.0.1'],
  ]) {
    test(`${alias} redirects to ${canonical} without losing path or query`, async () => {
      for (const path of [
        '/',
        '/login?locale=id',
        '/invite?token=synthetic%2Btoken&locale=en',
        '/app/settings?tab=security',
      ]) {
        const response = await route(
          `http://${alias}:3002${path}`,
          `http://${canonical}:3002`,
        );
        expect(response.status).toBe(307);
        // Next's experimental helper drops destination ports; verify the
        // configured port separately and cover the full URL in the live smoke.
        const redirects = await nextConfig.redirects!();
        expect(redirects[0].destination).toBe(
          `http://${canonical}:3002/:path*`,
        );
        expect(response.headers.get('location')).toBe(
          `http://${canonical}${path}`,
        );
      }
    });

    test(`${canonical} does not redirect to itself`, async () => {
      const response = await route(
        `http://${canonical}:3002/login?locale=id`,
        `http://${canonical}:3002`,
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
    });
  }

  test('does not redirect unrelated or lookalike hosts', async () => {
    for (const host of [
      '192.168.1.20',
      '127x0x0x1',
      'localhost.attacker.test',
    ]) {
      const response = await route(
        `http://${host}:3002/login`,
        'http://localhost:3002',
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
    }
  });

  test('does not send local requests to a non-loopback auth deployment', async () => {
    const response = await route(
      'http://localhost:3002/login',
      'https://auth.example.com',
    );
    expect(response.headers.get('location')).toBeNull();
  });

  test('leaves production routing unchanged', async () => {
    const response = await route(
      'http://localhost:3002/login',
      'http://127.0.0.1:3002',
      'production',
    );
    expect(response.headers.get('location')).toBeNull();
  });
});
