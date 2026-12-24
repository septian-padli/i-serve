# syntax=docker/dockerfile:1.7

ARG BUN_VERSION=1.3.14

FROM oven/bun:${BUN_VERSION}-slim AS base
WORKDIR /app

FROM base AS deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM base AS prod-deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM base AS builder
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY package.json bun.lock next.config.ts tsconfig.json postcss.config.mjs components.json next-env.d.ts ./
COPY public ./public
COPY src ./src
COPY drizzle ./drizzle
COPY scripts ./scripts
COPY tests ./tests
COPY e2e ./e2e
# Drop the build cache before it reaches the runner stage: it is never read at
# runtime and adds ~117MB to every image pull on the VPS.
RUN bun run build && rm -rf .next/cache

FROM base AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

COPY --from=builder --chown=bun:bun /app/package.json /app/bun.lock /app/next.config.ts /app/tsconfig.json ./
COPY --from=prod-deps --chown=bun:bun /app/node_modules ./node_modules
COPY --from=builder --chown=bun:bun /app/public ./public
COPY --from=builder --chown=bun:bun /app/.next ./.next
COPY --from=builder --chown=bun:bun /app/src ./src
COPY --from=builder --chown=bun:bun /app/drizzle ./drizzle
COPY --from=builder --chown=bun:bun /app/scripts/database ./scripts/database
COPY --from=builder --chown=bun:bun /app/scripts/auth ./scripts/auth
COPY --from=builder --chown=bun:bun /app/scripts/runtime ./scripts/runtime
COPY --from=builder --chown=bun:bun /app/scripts/test ./scripts/test
COPY --from=builder --chown=bun:bun /app/scripts/test-env ./scripts/test-env
# The staging reset runs this guard from the deployed image (ADR-069).
COPY --from=builder --chown=bun:bun /app/scripts/storage ./scripts/storage
RUN mkdir -p /var/lib/iserve/tmp-evidence && chown -R bun:bun /var/lib/iserve/tmp-evidence

USER bun
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["bun", "--bun", "next", "start", "-H", "0.0.0.0", "-p", "3000"]
