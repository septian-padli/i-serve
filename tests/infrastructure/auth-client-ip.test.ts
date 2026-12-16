import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import {
  clientIpFromHeaders,
  normalizeClientIp,
  resetClientIpConfigForTests,
  trustedClientIp,
} from '../../src/infrastructure/auth/client-ip';
import { allowRequest } from '../../src/infrastructure/auth/request-limit';
import { resetAuthCooldowns } from '../../src/infrastructure/auth/cooldown';
import { parseServerEnvironment } from '../../src/infrastructure/config/env';

const BASE_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://iserve:secret@127.0.0.1:5434/iserve',
  BETTER_AUTH_SECRET: 'a'.repeat(32),
  BETTER_AUTH_URL: 'http://localhost:3000',
} satisfies Record<string, string>;

const saved = new Map<string, string | undefined>();

function setEnvironment(overrides: Record<string, string>): void {
  for (const key of Object.keys(overrides)) {
    if (!saved.has(key)) saved.set(key, process.env[key]);
    process.env[key] = overrides[key];
  }
  resetClientIpConfigForTests();
}

beforeAll(() => {
  for (const [key, value] of Object.entries(BASE_ENV)) {
    if (!saved.has(key)) saved.set(key, process.env[key]);
    process.env[key] = value;
  }
});

afterAll(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  resetClientIpConfigForTests();
  resetAuthCooldowns();
});

beforeEach(() => {
  setEnvironment({ TRUSTED_CLIENT_IP_HEADER: '' });
  resetAuthCooldowns();
});

describe('normalizeClientIp', () => {
  test('accepts plain IPv4 and IPv6 addresses', () => {
    expect(normalizeClientIp('203.0.113.7')).toBe('203.0.113.7');
    expect(normalizeClientIp('2001:db8::1')).toBe('2001:db8::1');
  });

  test('strips an IPv4 port, IPv6 brackets and an IPv6 port', () => {
    expect(normalizeClientIp('203.0.113.7:443')).toBe('203.0.113.7');
    expect(normalizeClientIp('[2001:db8::1]')).toBe('2001:db8::1');
    expect(normalizeClientIp('[2001:db8::1]:443')).toBe('2001:db8::1');
  });

  test('drops an IPv6 zone index', () => {
    expect(normalizeClientIp('fe80::1%eth0')).toBe('fe80::1');
    expect(normalizeClientIp('[fe80::1%25eth0]:443')).toBe('fe80::1');
  });

  test('trims surrounding whitespace and rejects empty or invalid values', () => {
    expect(normalizeClientIp('  198.51.100.4  ')).toBe('198.51.100.4');
    expect(normalizeClientIp('')).toBeNull();
    expect(normalizeClientIp('   ')).toBeNull();
    expect(normalizeClientIp(null)).toBeNull();
    expect(normalizeClientIp(undefined)).toBeNull();
    expect(normalizeClientIp('not-an-ip')).toBeNull();
    expect(normalizeClientIp('[2001:db8::1')).toBeNull();
    expect(normalizeClientIp('999.1.1.1')).toBeNull();
    expect(normalizeClientIp('203.0.113.7:not-a-port')).toBeNull();
  });
});

describe('clientIpFromHeaders', () => {
  test('ignores the header when trust is disabled', () => {
    const headers = new Headers({ 'cf-connecting-ip': '203.0.113.7' });
    expect(clientIpFromHeaders(headers, '')).toBeNull();
  });

  test('reads only the configured header', () => {
    const headers = new Headers({
      'cf-connecting-ip': '203.0.113.7',
      'x-forwarded-for': '198.51.100.9',
    });
    expect(clientIpFromHeaders(headers, 'cf-connecting-ip')).toBe(
      '203.0.113.7',
    );
  });

  test('returns null for a missing or malformed configured header', () => {
    expect(clientIpFromHeaders(new Headers(), 'cf-connecting-ip')).toBeNull();
    expect(
      clientIpFromHeaders(
        new Headers({ 'cf-connecting-ip': 'unknown' }),
        'cf-connecting-ip',
      ),
    ).toBeNull();
  });
});

describe('trustedClientIp', () => {
  test('ignores every forwarded header by default', () => {
    const headers = new Headers({
      'cf-connecting-ip': '203.0.113.7',
      'x-forwarded-for': '198.51.100.9',
    });
    expect(trustedClientIp(headers)).toBeNull();
  });

  test('uses the configured Cloudflare header once explicitly enabled', () => {
    setEnvironment({ TRUSTED_CLIENT_IP_HEADER: 'cf-connecting-ip' });
    expect(
      trustedClientIp(new Headers({ 'cf-connecting-ip': '203.0.113.7' })),
    ).toBe('203.0.113.7');
    expect(
      trustedClientIp(new Headers({ 'x-forwarded-for': '198.51.100.9' })),
    ).toBeNull();
  });

  test('rejects an unknown trust header at parse time', () => {
    expect(() =>
      parseServerEnvironment({
        ...BASE_ENV,
        TRUSTED_CLIENT_IP_HEADER: 'x-forwarded-for',
      } as unknown as NodeJS.ProcessEnv),
    ).toThrow(/Invalid server configuration/);
  });
});

describe('allowRequest', () => {
  function request(headers: Record<string, string> = {}): Request {
    return new Request('http://localhost/api/v1/auth/google/start', {
      method: 'POST',
      headers,
    });
  }

  test('shares one coarse bucket while no trusted header is configured', () => {
    const policy = { max: 2, windowMs: 60_000 };
    expect(
      allowRequest(
        request({ 'cf-connecting-ip': '203.0.113.7' }),
        'start',
        policy,
      ),
    ).toBe(true);
    expect(
      allowRequest(
        request({ 'cf-connecting-ip': '198.51.100.9' }),
        'start',
        policy,
      ),
    ).toBe(true);
    expect(
      allowRequest(
        request({ 'cf-connecting-ip': '192.0.2.1' }),
        'start',
        policy,
      ),
    ).toBe(false);
  });

  test('buckets per trusted address when the header is enabled', () => {
    setEnvironment({ TRUSTED_CLIENT_IP_HEADER: 'cf-connecting-ip' });
    const policy = { max: 1, windowMs: 60_000 };
    expect(
      allowRequest(
        request({ 'cf-connecting-ip': '203.0.113.7' }),
        'start',
        policy,
      ),
    ).toBe(true);
    expect(
      allowRequest(
        request({ 'cf-connecting-ip': '203.0.113.7' }),
        'start',
        policy,
      ),
    ).toBe(false);
    expect(
      allowRequest(
        request({ 'cf-connecting-ip': '198.51.100.9' }),
        'start',
        policy,
      ),
    ).toBe(true);
  });

  test('falls back to the shared bucket when the trusted header is malformed', () => {
    setEnvironment({ TRUSTED_CLIENT_IP_HEADER: 'cf-connecting-ip' });
    const policy = { max: 1, windowMs: 60_000 };
    expect(
      allowRequest(request({ 'cf-connecting-ip': 'unknown' }), 'start', policy),
    ).toBe(true);
    expect(
      allowRequest(request({ 'cf-connecting-ip': 'unknown' }), 'start', policy),
    ).toBe(false);
  });
});
