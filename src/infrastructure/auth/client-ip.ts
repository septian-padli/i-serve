import { isIP } from 'node:net';
import { getServerEnvironment } from '../config/env';

/**
 * Client-IP trust policy.
 *
 * Next Route Handlers expose no peer socket, so a forwarded address can only be
 * believed when the deployment guarantees that the application port is
 * reachable exclusively through the trusted ingress. The supported header is
 * Cloudflare's `cf-connecting-ip`, which the edge sets to the end-user address;
 * `X-Forwarded-For` is deliberately not supported because its chain is
 * client-supplied and hop counting is deployment-specific. Leaving the header
 * unset keeps the coarse shared limiter and ignores every forwarded value.
 */
export type TrustedClientIpHeader = '' | 'cf-connecting-ip';

export function normalizeClientIp(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  let candidate = value.trim();
  if (candidate === '') return null;

  // Bracketed IPv6, optionally with a port: `[2001:db8::1]:443`.
  if (candidate.startsWith('[')) {
    const end = candidate.indexOf(']');
    if (end < 0) return null;
    candidate = candidate.slice(1, end);
  } else {
    // Unbracketed IPv4 with a port: `203.0.113.7:443`. A bare IPv6 address
    // contains multiple colons, so only the IPv4 shape is stripped.
    const ipv4WithPort = candidate.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
    if (ipv4WithPort) candidate = ipv4WithPort[1] as string;
  }

  // Drop an IPv6 zone index; it never affects the address identity.
  const zone = candidate.indexOf('%');
  if (zone >= 0) candidate = candidate.slice(0, zone);
  return isIP(candidate) === 0 ? null : candidate;
}

/** Reads and validates one trusted forwarded address, if configured. */
export function clientIpFromHeaders(
  headers: Headers,
  header: TrustedClientIpHeader,
): string | null {
  if (header === '') return null;
  return normalizeClientIp(headers.get(header));
}

let configuredHeaderCache: TrustedClientIpHeader | null = null;

function configuredHeader(): TrustedClientIpHeader {
  configuredHeaderCache ??= getServerEnvironment().TRUSTED_CLIENT_IP_HEADER;
  return configuredHeaderCache;
}

/** Resolves the request's trusted client address, or `null` when untrusted. */
export function trustedClientIp(headers: Headers): string | null {
  return clientIpFromHeaders(headers, configuredHeader());
}

/** Test-only reset so the trust matrix can be exercised in one process. */
export function resetClientIpConfigForTests(): void {
  configuredHeaderCache = null;
}
