import { describe, expect, test } from 'bun:test';
import type { DestinationStream } from 'pino';
import {
  createLogger,
  REDACT_PATHS,
} from '../../../src/infrastructure/observability/logger';
import { requestLogContext } from '../../../src/infrastructure/observability/request-context';

function captureLines() {
  const lines: string[] = [];
  const destination: DestinationStream = {
    write(line: string) {
      lines.push(line);
    },
  };
  return { lines, destination };
}

describe('structured logging', () => {
  test('redacts credentials, tokens, transcripts and audio', () => {
    const { lines, destination } = captureLines();
    const logger = createLogger({ level: 'info', destination });

    logger.info(
      {
        cookie: 'session=raw-cookie',
        authorization: 'Bearer raw-bearer',
        password: 'raw-password',
        passwordHash: 'raw-hash',
        token: 'raw-token',
        accessToken: 'raw-access',
        refreshToken: 'raw-refresh',
        providerToken: 'raw-provider',
        secret: 'raw-secret',
        clientSecret: 'raw-client-secret',
        transcript: 'raw-transcript',
        transcriptText: 'raw-transcript-text',
        audio: 'raw-audio',
        audioBase64: 'cmF3LWF1ZGlv',
        body: { password: 'raw-body-password' },
        req: {
          headers: {
            cookie: 'session=raw-nested-cookie',
            authorization: 'Bearer raw-nested-bearer',
          },
          body: { email: 'student@example.test' },
        },
      },
      'probe',
    );

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]);
    expect(parsed.cookie).toBe('[REDACTED]');
    expect(parsed.authorization).toBe('[REDACTED]');
    expect(parsed.password).toBe('[REDACTED]');
    expect(parsed.token).toBe('[REDACTED]');
    expect(parsed.secret).toBe('[REDACTED]');
    expect(parsed.providerToken).toBe('[REDACTED]');
    expect(parsed.transcript).toBe('[REDACTED]');
    expect(parsed.audio).toBe('[REDACTED]');
    expect(parsed.body).toBe('[REDACTED]');
    expect(parsed.req.headers.cookie).toBe('[REDACTED]');
    expect(parsed.req.headers.authorization).toBe('[REDACTED]');
    expect(parsed.req.body).toBe('[REDACTED]');

    for (const leaked of [
      'raw-cookie',
      'raw-bearer',
      'raw-password',
      'raw-hash',
      'raw-token',
      'raw-access',
      'raw-refresh',
      'raw-provider',
      'raw-secret',
      'raw-client-secret',
      'raw-transcript',
      'raw-audio',
      'raw-nested-cookie',
      'raw-nested-bearer',
      'student@example.test',
    ]) {
      expect(lines[0]).not.toContain(leaked);
    }
  });

  test('logs request correlation without body, query or headers', () => {
    const request = new Request(
      'http://127.0.0.1:3000/app?token=query-secret&email=a%40b.test',
      {
        method: 'POST',
        headers: {
          cookie: 'session=header-secret',
          authorization: 'Bearer header-bearer',
        },
      },
    );

    const context = requestLogContext(request, 'req-1');
    expect(context).toEqual({
      requestId: 'req-1',
      method: 'POST',
      path: '/app',
    });
    const serialized = JSON.stringify(context);
    expect(serialized).not.toContain('query-secret');
    expect(serialized).not.toContain('header-secret');
    expect(serialized).not.toContain('header-bearer');
  });

  test('covers every required sensitive field category', () => {
    for (const required of [
      'cookie',
      'authorization',
      'password',
      'token',
      'secret',
      'providerToken',
      'transcript',
      'audio',
      'body',
    ]) {
      expect(REDACT_PATHS.some((path) => path.includes(required))).toBe(true);
    }
  });
});
