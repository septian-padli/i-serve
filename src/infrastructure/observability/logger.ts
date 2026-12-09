import pino, {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
} from 'pino';

/**
 * Fields that must never reach a log sink. Covers inbound cookies and bearer
 * headers, credentials, session and provider tokens, transcripts and audio, and
 * raw request bodies (payloads are opt-in, never default).
 */
export const REDACT_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'res.headers["set-cookie"]',
  'headers.cookie',
  'headers.authorization',
  'headers["set-cookie"]',
  'cookie',
  'cookies',
  'authorization',
  'password',
  'passwordHash',
  'newPassword',
  'currentPassword',
  'confirmPassword',
  'token',
  'accessToken',
  'refreshToken',
  'idToken',
  'sessionToken',
  'authToken',
  'providerToken',
  'providerAccessToken',
  'providerRefreshToken',
  'secret',
  'clientSecret',
  'apiKey',
  'transcript',
  'transcriptText',
  'transcripts',
  'audio',
  'audioData',
  'audioBase64',
  'audioBuffer',
  'audioUrl',
  'body',
  'req.body',
] as const;

const REDACTION_CENSOR = '[REDACTED]';

export interface CreateLoggerOptions {
  level?: string;
  name?: string;
  destination?: DestinationStream;
}

/** Creates the shared structured logger shape; callers own the sink. */
export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const config: LoggerOptions = {
    level: options.level ?? process.env.LOG_LEVEL ?? 'info',
    base: { service: 'i-serve' },
    redact: {
      paths: [...REDACT_PATHS],
      censor: REDACTION_CENSOR,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(options.name ? { name: options.name } : {}),
  };

  return options.destination ? pino(config, options.destination) : pino(config);
}

// Survives Next.js development module reloads without stacking loggers.
const globalForLogger = globalThis as typeof globalThis & {
  __iserveLogger?: Logger;
};

/** Process-wide logger singleton for server code. */
export function getLogger(): Logger {
  globalForLogger.__iserveLogger ??= createLogger();
  return globalForLogger.__iserveLogger;
}
