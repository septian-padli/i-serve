/**
 * Explicit loopback-only target allowlist. Capacity verification never targets
 * external hosts, production/owner-dev targets, or real service endpoints.
 */
export const ALLOWED_LOCAL_TARGETS = [
  'simulation://local',
  'loopback://127.0.0.1',
  'loopback://[::1]',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://[::1]:3000',
  'ws://127.0.0.1:3001',
  'ws://[::1]:3001',
] as const;

export type AllowedLocalTarget = (typeof ALLOWED_LOCAL_TARGETS)[number];

/** Default target used when no explicit target is supplied. */
export const DEFAULT_LOCAL_TARGET: AllowedLocalTarget = 'simulation://local';

const LOOPBACK_HOST_RE = /^(?:127\.0\.0\.1|\[::1\]|::1)$/;
const LOOPBACK_PORT_RE = /^(?:3000|3001)$/;
const FORBIDDEN_KEYWORDS = [
  'production',
  'staging',
  'dev.i-serve',
  'i-serve.web.id',
  '103.178.175.120',
  'db:5432',
  'garage:3900',
];

export class TargetRefusedError extends Error {
  constructor(target: string, reason: string) {
    super(`Target refused (${reason}): ${target}`);
    this.name = 'TargetRefusedError';
  }
}

/**
 * Validate a target against the explicit allowlist and loopback-only constraints.
 * Refuses any external, production, owner-dev, credentialed or non-loopback value.
 */
export function assertAllowedLocalTarget(target: string): AllowedLocalTarget {
  if (target.includes('@') || target.includes('?') || target.includes('#')) {
    throw new TargetRefusedError(
      target,
      'credentials or query/fragment present',
    );
  }
  const lower = target.toLowerCase();
  for (const keyword of FORBIDDEN_KEYWORDS) {
    if (lower.includes(keyword)) {
      throw new TargetRefusedError(
        target,
        'forbidden production/staging keyword',
      );
    }
  }

  if ((ALLOWED_LOCAL_TARGETS as readonly string[]).includes(target)) {
    return target as AllowedLocalTarget;
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    throw new TargetRefusedError(target, 'not an approved local target');
  }
  if (!['http:', 'ws:'].includes(parsed.protocol)) {
    throw new TargetRefusedError(target, 'protocol not allowed');
  }
  if (!LOOPBACK_HOST_RE.test(parsed.hostname)) {
    throw new TargetRefusedError(target, 'non-loopback host');
  }
  if (parsed.port && !LOOPBACK_PORT_RE.test(parsed.port)) {
    throw new TargetRefusedError(target, 'port outside approved local range');
  }
  throw new TargetRefusedError(target, 'not on explicit local allowlist');
}

/** True when the target is an explicit opt-in loopback smoke endpoint. */
export function isSmokeTarget(target: AllowedLocalTarget): boolean {
  return target.startsWith('http://') || target.startsWith('ws://');
}

/** Requires explicit opt-in before addressing an HTTP/WS loopback target. */
export function assertSmokeAllowed(
  target: AllowedLocalTarget,
  smokeEnabled: boolean,
): void {
  if (isSmokeTarget(target) && !smokeEnabled) {
    throw new TargetRefusedError(target, 'smoke mode requires explicit opt-in');
  }
}
