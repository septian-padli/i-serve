import { networkInterfaces } from 'node:os';
import type { NextConfig } from 'next';

/**
 * Resolve hostnames allowed to request development assets and HMR WebSockets.
 * Includes the host's active non-internal IPv4 addresses and the hostname of
 * the configured auth origin, so phones can hydrate and run client components
 * during `next dev` over both a LAN IP and a trusted tunnel or Tailscale Serve
 * hostname, without hardcoding either.
 */
function resolveDevelopmentOrigins(): string[] {
  const addresses = Object.values(networkInterfaces()).flatMap((group) =>
    (group ?? [])
      .filter((iface) => !iface.internal && iface.family === 'IPv4')
      .map((iface) => iface.address),
  );

  const configured = process.env.BETTER_AUTH_URL;
  const authHostname =
    configured && URL.canParse(configured)
      ? new URL(configured).hostname
      : null;

  return Array.from(
    new Set([
      '127.0.0.1',
      ...addresses,
      ...(authHostname ? [authHostname] : []),
    ]),
  );
}

/**
 * Development-only bundling and LAN-origin workarounds.
 *
 * `next dev` (Turbopack) externalizes a fixed package list — including `pino`
 * and the AWS SDK — and loads each through a hashed symlink such as
 * `.next/dev/node_modules/pino-28069d5257187539`, created lazily on the first
 * request. Running that dev server under Bun, those symlinks never resolve from
 * the compiled chunks, so every route importing them failed with
 * "Failed to load external module …" and answered 500 before application code
 * ran (Lecturer invitations, asset presigning). Compiling the packages into the
 * server bundle removes the symlink round-trip.
 *
 * `thread-stream` is aliased to a stub because `pino/lib/transport.js` requires
 * it eagerly for `pino.transport()`, which this codebase never uses.
 *
 * Production builds resolve the externals correctly, so this stays scoped to
 * development and leaves the shipped bundle unchanged.
 */
const developmentOnly: NextConfig =
  process.env.NODE_ENV === 'production'
    ? {}
    : {
        allowedDevOrigins: resolveDevelopmentOrigins(),
        transpilePackages: [
          'pino',
          'pino-std-serializers',
          '@aws-sdk/client-s3',
          '@aws-sdk/s3-request-presigner',
        ],
        turbopack: {
          resolveAlias: {
            'thread-stream':
              './src/infrastructure/observability/thread-stream-stub.cjs',
          },
        },
      };

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...developmentOnly,
  async redirects() {
    if (
      process.env.NODE_ENV !== 'development' ||
      !process.env.BETTER_AUTH_URL
    ) {
      return [];
    }
    const canonical = new URL(process.env.BETTER_AUTH_URL);
    const loopbackHosts = ['localhost', '127.0.0.1'];
    if (
      !loopbackHosts.includes(canonical.hostname) ||
      !['http:', 'https:'].includes(canonical.protocol)
    ) {
      return [];
    }

    // Keep OAuth state and session cookies on one host before sign-in starts.
    return loopbackHosts
      .filter((hostname) => hostname !== canonical.hostname)
      .map((hostname) => ({
        source: '/:path*',
        has: [
          { type: 'host' as const, value: hostname.replaceAll('.', '\\.') },
        ],
        destination: `${canonical.origin}/:path*`,
        permanent: false,
      }));
  },
  async headers() {
    // Invitation links carry a bearer token. Keep them out of caches and stop
    // the token from leaking to any third party through the Referer header.
    return [
      {
        source: '/invite',
        headers: [
          { key: 'Cache-Control', value: 'no-store, max-age=0' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ];
  },
};

export default nextConfig;
