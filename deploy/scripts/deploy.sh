#!/usr/bin/env bash
set -Eeuo pipefail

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

if [[ ! "$NEW_IMAGE" =~ ^[A-Za-z0-9][A-Za-z0-9._/@:-]+$ || "${#NEW_IMAGE}" -gt 512 ]]; then
  echo "Error: invalid target image reference" >&2
  exit 1
fi

if [[ ! -d "$ENV_DIR" ]]; then
  echo "Error: deploy directory does not exist: $ENV_DIR" >&2
  exit 1
fi

COMPOSE_FILE="$ENV_DIR/compose.yaml"
ENV_FILE="$ENV_DIR/.env"

if [[ ! -f "$COMPOSE_FILE" || -L "$COMPOSE_FILE" ]]; then
  echo "Error: compose.yaml not found as a regular file at $COMPOSE_FILE" >&2
  exit 1
fi
if [[ ! -f "$ENV_FILE" || -L "$ENV_FILE" ]]; then
  echo "Error: .env not found as a regular file at $ENV_FILE" >&2
  exit 1
fi
if [[ ! -O "$ENV_FILE" ]]; then
  echo "Error: .env must be owned by the deployment user: $ENV_FILE" >&2
  exit 1
fi

PREV_IMAGE="$(grep -E '^APP_IMAGE=' "$ENV_FILE" | head -n 1 | cut -d '=' -f 2- | tr -d '\r' || true)"
echo "Deploy directory: $ENV_DIR"
echo "Previous APP_IMAGE: ${PREV_IMAGE:-<unset>}"
echo "Target APP_IMAGE:   $NEW_IMAGE"

TMP_ENV=""
RESTART_NEEDED=0
HAS_GARAGE=0
STACK_SERVICES=(app realtime worker)

cleanup() {
  if [[ -n "$TMP_ENV" ]]; then
    rm -f "$TMP_ENV"
  fi
}
trap cleanup EXIT

# Remove leftover temp files from an interrupted previous run. Only files owned
# by this user are touched; the active .env is never modified here.
for stale in "${ENV_FILE}".tmp.*; do
  if [[ -f "$stale" && -O "$stale" ]]; then
    rm -f "$stale"
  fi
done

compose() {
  docker compose --profile full -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

fail_deploy() {
  echo "$1" >&2
  false
}

pull_target_image() {
  local compose_cmd=(docker compose --profile full -f "$COMPOSE_FILE" --env-file "$ENV_FILE")
  if command -v timeout >/dev/null 2>&1; then
    timeout 300 "${compose_cmd[@]}" pull --quiet app realtime worker
  else
    "${compose_cmd[@]}" pull --quiet app realtime worker
  fi
}

on_error() {
  local exit_code=$?
  set +e
  trap - ERR

  echo "ERROR: Deployment failed (exit code $exit_code)." >&2
  echo "Recent container logs (app, realtime, worker):" >&2
  compose logs --tail=40 app realtime worker >&2 || true
  echo "Database rollback is NOT performed by this script; applied migrations stay in place." >&2

  if [[ "$RESTART_NEEDED" == "1" && -n "$PREV_IMAGE" ]]; then
    echo "Application rollback: restarting the previous stack with APP_IMAGE=$PREV_IMAGE..." >&2
    export APP_IMAGE="$PREV_IMAGE"
    if compose up -d --wait "${STACK_SERVICES[@]}"; then
      echo "Application rollback completed; $ENV_FILE still references $PREV_IMAGE." >&2
    else
      echo "ERROR: automatic application rollback failed; manual recovery required." >&2
      echo "Manual retry: $0 $ENV_DIR $PREV_IMAGE (database restore is a separate operation)." >&2
      compose --profile full ps >&2 || true
    fi
  elif [[ -n "$PREV_IMAGE" ]]; then
    echo "No service was restarted; the previous stack remains untouched." >&2
    echo "Rollback hint: $0 $ENV_DIR $PREV_IMAGE (database restore is a separate operation)." >&2
  fi

  exit "$exit_code"
}
trap on_error ERR

# Stage the candidate image only in the compose process environment. The host
# .env keeps the previous immutable digest until every rollout check passes.
export APP_IMAGE="$NEW_IMAGE"
cd "$ENV_DIR"

echo "Resolving Compose services..."
compose_services="$(compose config --services)"
for required_service in app realtime worker; do
  if ! printf '%s\n' "$compose_services" | grep -qx "$required_service"; then
    echo "Error: compose.yaml does not define required service $required_service" >&2
    exit 1
  fi
done
if printf '%s\n' "$compose_services" | grep -qx garage; then
  HAS_GARAGE=1
  STACK_SERVICES=(garage app realtime worker)
else
  HAS_GARAGE=0
  STACK_SERVICES=(app realtime worker)
fi

echo "Ensuring database service is up and healthy..."
compose up -d --wait db

echo "Pulling target app image..."
pull_ok=0
for attempt in 1 2 3; do
  if pull_target_image; then
    pull_ok=1
    break
  fi
  echo "Pull attempt ${attempt}/3 failed or timed out; retrying in 5s..." >&2
  if [[ "$attempt" -lt 3 ]]; then
    sleep 5
  fi
done
if [[ "$pull_ok" -ne 1 ]]; then
  echo "Error: Failed to pull $NEW_IMAGE after 3 attempts" >&2
  exit 1
fi

echo "Checking deployment AI configuration in $ENV_FILE..."
 preflight_args=()
 if [[ "$(basename "$ENV_DIR")" == "staging" ]]; then
   preflight_args+=(--require-profile client)
 elif [[ "$(basename "$ENV_DIR")" == "production" ]]; then
   preflight_args+=(--production --require-profile client)
 fi
if ! compose run --rm --no-deps -T app bun \
  scripts/runtime/ai-deployment-preflight.ts --stdin \
  ${preflight_args[@]+"${preflight_args[@]}"} < "$ENV_FILE"; then
  echo "Error: Deployment AI preflight rejected $ENV_FILE; rollout stopped before migrations or service restart." >&2
  exit 1
fi

echo "Stopping old writers (app, realtime, worker) before migrations..."
RESTART_NEEDED=1
running_writers="$(compose ps -q --status running app realtime worker)"
if [[ -n "$running_writers" ]]; then
  compose stop app realtime worker
else
  echo "No running writers to stop."
fi

echo "Running one-off Drizzle database migrations..."
compose run --rm --no-deps app bun scripts/database/migrate.ts

echo "Starting updated full stack (${STACK_SERVICES[*]})..."
compose up -d --wait "${STACK_SERVICES[@]}"

echo "Verifying database connectivity and target..."
db_probe="$(compose exec -T db sh -c 'pg_isready -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" && psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT 1"')"
if [[ "$(printf '%s' "$db_probe" | tr -d '[:space:]')" != "1" ]]; then
  fail_deploy "Error: database probe did not return the expected result"
fi

if [[ "$HAS_GARAGE" == "1" ]]; then
  echo "Verifying Garage service health..."
  compose exec -T garage /garage -c /etc/garage.toml health >/dev/null
else
  echo "Garage service is not part of this Compose target; storage is verified through app readiness."
fi

for service in app realtime; do
  if [[ -z "$(compose ps -q --status running "$service")" ]]; then
    fail_deploy "Error: $service service is not running"
  fi
done

echo "Verifying container health JSON endpoints..."
compose exec -T app bun -e "
  for (const path of ['/api/health', '/api/health/ready']) {
    const res = await fetch('http://127.0.0.1:3000' + path);
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      console.error('Health check failed for ' + path + ': non-JSON response ' + res.status);
      process.exit(1);
    }
    if (!res.ok || body?.status !== 'ok') {
      console.error('Health check failed for ' + path + ': ' + res.status + ' ' + text);
      process.exit(1);
    }
    console.log(path + ' -> ' + res.status + ' ' + JSON.stringify(body));
  }
"

echo "Verifying realtime gateway port 3001..."
compose exec -T realtime bun -e "
  const socket = await Bun.connect({
    hostname: '127.0.0.1',
    port: Number(process.env.REALTIME_PORT ?? 3001),
    socket: { data() {} },
  });
  socket.end();
  console.log('realtime:3001 -> listening');
"

echo "Verifying worker container and heartbeat health..."
worker_id="$(compose ps -q --status running worker)"
if [[ -z "$worker_id" ]]; then
  fail_deploy "Error: worker service is not running"
fi
worker_health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$worker_id")"
if [[ "$worker_health" != "healthy" ]]; then
  fail_deploy "Error: worker health status is ${worker_health:-unknown}"
fi
echo "worker -> running and healthy ($worker_id)"

compose --profile full ps

echo "Persisting APP_IMAGE atomically to $ENV_FILE..."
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
if ! grep -Fqx "APP_IMAGE=$NEW_IMAGE" "$TMP_ENV"; then
  fail_deploy "Error: staged .env does not contain the target APP_IMAGE"
fi
chmod 600 "$TMP_ENV"
mv -f "$TMP_ENV" "$ENV_FILE"
chmod 600 "$ENV_FILE"
TMP_ENV=""
RESTART_NEEDED=0

echo "Pruning dangling images older than 168h..."
docker image prune -f --filter "until=168h" >/dev/null 2>&1 || true

echo "Deployment succeeded for $NEW_IMAGE"
