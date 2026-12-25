#!/usr/bin/env bash
# Verify the packaged final image has every artifact the deployed Compose and
# deploy scripts execute. The inventory is derived from Dockerfile runner COPY
# instructions and from the bun/start commands in deploy/ and compose files.
set -euo pipefail

readonly IMAGE="${1:?usage: verify-docker-image.sh <image-ref>}"

# Every runner COPY target, plus every script the deployed ops invoke. The
# Dockerfile must copy each of these into the runner stage; a missing item must
# fail here, not on the VPS during a staging reset.
readonly REQUIRED_PATHS=(
  /app/package.json
  /app/bun.lock
  /app/next.config.ts
  /app/tsconfig.json
  /app/node_modules
  /app/public
  /app/.next/BUILD_ID
  /app/.next/server
  /app/.next/static
  /app/src
  /app/drizzle
  /app/scripts/database/migrate.ts
  /app/scripts/database/reset.ts
  /app/scripts/database/seed.ts
  /app/scripts/database/seed-accounts.ts
  /app/scripts/database/seed-banners.ts
  /app/scripts/database/guard.ts
  /app/scripts/database/seed-content.ts
  /app/scripts/database/fixtures
  /app/scripts/auth/bootstrap-lecturer.ts
  /app/scripts/auth/reconcile-profiles.ts
  /app/scripts/runtime/start-realtime.ts
  /app/scripts/runtime/start-worker.ts
  /app/scripts/runtime/ai-deployment-preflight.ts
  /app/scripts/storage/backup-object.ts
  /app/scripts/storage/backup-garage-assets.ts
  /app/scripts/storage/purge-staging-bucket.ts
)

# Read-only checks in one disposable container. No application or operational
# entrypoint is invoked; no environment or database connection is needed.
docker run --rm --entrypoint sh "$IMAGE" -c '
  missing=0
  for path do
    if ! test -r "$path"; then
      printf "Final image is missing or cannot read required path: %s\n" "$path" >&2
      missing=1
    fi
  done
  for path in /app/tests /app/e2e /app/verification /app/docs /app/.env /app/.next/cache; do
    if test -e "$path"; then
      printf "Final image unnecessarily contains: %s\n" "$path" >&2
      missing=1
    fi
  done
  if test -d /app/public/assets/audio/tts/questions && find /app/public/assets/audio/tts/questions -type f -name "*.wav" | grep -q .; then
    printf "Final image exposes local fixture or downloaded question audio\n" >&2
    missing=1
  fi
  for path in /app/public/assets/images /app/public/assets/logo; do
    if ! test -d "$path"; then
      printf "Final image is missing required application assets: %s\n" "$path" >&2
      missing=1
    fi
  done
  if ! bun -e "await Promise.all([import(\"/app/src/infrastructure/ai/tts/gemini-tts-generator.ts\"), import(\"/app/src/worker/heartbeat.ts\"), import(\"/app/scripts/database/guard.ts\"), import(\"/app/scripts/storage/backup-object.ts\"), import(\"/app/scripts/storage/backup-garage-assets.ts\"), import(\"/app/scripts/storage/purge-staging-bucket.ts\")])" >/dev/null; then
    printf "Final image cannot resolve TTS, worker heartbeat, database, or storage maintenance imports\n" >&2
    missing=1
  fi
  exit "$missing"
' _ "${REQUIRED_PATHS[@]}"

# The final image must stay non-root and keep its healthcheck.
user="$(docker image inspect --format '{{.Config.User}}' "$IMAGE")"
if [[ "$user" != "bun" ]]; then
  printf 'Final image must run as user bun, got: %s\n' "$user" >&2
  exit 1
fi
if [[ "$(docker image inspect --format '{{len .Config.Healthcheck.Test}}' "$IMAGE")" == "0" ]]; then
  printf 'Final image has no HEALTHCHECK\n' >&2
  exit 1
fi
printf 'Final image verification passed for %s\n' "$IMAGE"
