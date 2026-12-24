#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <env-dir> <app-image>" >&2
  exit 1
fi

ENV_DIR="$1"
NEW_IMAGE="$2"

if [[ -z "$ENV_DIR" || -z "$NEW_IMAGE" ]]; then
  echo "Error: env-dir and app-image must be non-empty" >&2
  exit 1
fi

if [[ ! -d "$ENV_DIR" ]]; then
  echo "Error: deploy directory does not exist: $ENV_DIR" >&2
  exit 1
fi

COMPOSE_FILE="$ENV_DIR/compose.yaml"
ENV_FILE="$ENV_DIR/.env"

if [[ ! -f "$COMPOSE_FILE" ]]; then
  echo "Error: compose.yaml not found at $COMPOSE_FILE" >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Error: .env not found at $ENV_FILE" >&2
  exit 1
fi

PREV_IMAGE="$(grep -E '^APP_IMAGE=' "$ENV_FILE" | head -n 1 | cut -d '=' -f 2- || true)"
echo "Deploy directory: $ENV_DIR"
echo "Previous APP_IMAGE: ${PREV_IMAGE:-<unset>}"
echo "Target APP_IMAGE:   $NEW_IMAGE"

on_error() {
  local exit_code=$?
  echo "ERROR: Deployment failed (exit code $exit_code)." >&2
  echo "Recent container logs (app, realtime, worker):" >&2
  docker compose --profile full -f "$COMPOSE_FILE" --env-file "$ENV_FILE" logs --tail=40 app realtime worker >&2 || true
  if [[ -n "${PREV_IMAGE:-}" ]]; then
    echo "Rollback hint: $0 $ENV_DIR $PREV_IMAGE" >&2
  fi
  exit "$exit_code"
}
trap on_error ERR

TMP_ENV="$(mktemp "${ENV_FILE}.tmp.XXXXXX")"
chmod 600 "$TMP_ENV"
NEW_IMAGE="$NEW_IMAGE" awk '
  BEGIN { updated = 0 }
  /^APP_IMAGE=/ {
    print "APP_IMAGE=" ENVIRON["NEW_IMAGE"]
    updated = 1
    next
  }
  { print }
  END {
    if (!updated) {
      print "APP_IMAGE=" ENVIRON["NEW_IMAGE"]
    }
  }
' "$ENV_FILE" > "$TMP_ENV"
mv -f "$TMP_ENV" "$ENV_FILE"
chmod 600 "$ENV_FILE"

cd "$ENV_DIR"

echo "Ensuring database service is up and healthy..."
docker compose up -d --wait db

echo "Pulling target app image..."
pull_ok=0
for attempt in 1 2 3; do
  if timeout 300 docker compose --profile full pull --quiet app realtime worker; then
    pull_ok=1
    break
  fi
  echo "Pull attempt ${attempt}/3 failed or timed out; retrying in 5s..." >&2
  sleep 5
done
if [[ "$pull_ok" -ne 1 ]]; then
  echo "Error: Failed to pull $NEW_IMAGE after 3 attempts" >&2
  exit 1
fi

echo "Checking deployment AI configuration in $ENV_FILE..."
preflight_args=()
if [[ "$(basename "$ENV_DIR")" == "production" ]]; then
  preflight_args+=(--production)
fi
if ! docker compose run --rm --no-deps -T app bun \
  scripts/runtime/ai-deployment-preflight.ts --stdin \
  ${preflight_args[@]+"${preflight_args[@]}"} < "$ENV_FILE"; then
  echo "Error: Deployment AI preflight rejected $ENV_FILE; rollout stopped before migrations or service restart." >&2
  exit 1
fi

echo "Running Drizzle database migrations..."
docker compose run --rm --no-deps app bun scripts/database/migrate.ts

echo "Starting updated full stack (app, realtime, worker)..."
docker compose --profile full up -d --wait garage app realtime worker

echo "Verifying container health endpoints..."
docker compose exec -T app bun -e "
  for (const path of ['/api/health', '/api/health/ready']) {
    const res = await fetch('http://127.0.0.1:3000' + path);
    const text = await res.text();
    if (!res.ok) {
      console.error('Health check failed for ' + path + ': ' + res.status + ' ' + text);
      process.exit(1);
    }
    console.log(path + ' -> ' + res.status + ' ' + text);
  }
"

echo "Verifying realtime gateway port 3001..."
docker compose exec -T realtime bun -e "
  const socket = await Bun.connect({
    hostname: '127.0.0.1',
    port: Number(process.env.REALTIME_PORT ?? 3001),
    socket: { data() {} },
  });
  socket.end();
  console.log('realtime:3001 -> listening');
"

echo "Verifying worker container status..."
worker_id="$(docker compose --profile full ps -q --status running worker)"
if [[ -z "$worker_id" ]]; then
  echo "Error: worker service is not running" >&2
  exit 1
fi
echo "worker -> running ($worker_id)"

docker compose --profile full ps

echo "Pruning dangling images older than 168h..."
docker image prune -f --filter "until=168h" >/dev/null 2>&1 || true

echo "Deployment succeeded for $NEW_IMAGE"
