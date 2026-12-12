import type { NextConfig } from 'next';

/**
 * Development-only bundling workaround.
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
