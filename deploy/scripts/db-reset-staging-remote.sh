#!/usr/bin/env bash
set -euo pipefail

readonly EXPECTED_HOST="iserve"
readonly STAGING_DIR="/opt/iserve/staging"
readonly COMPOSE_FILE="$STAGING_DIR/compose.yaml"
readonly ENV_FILE="$STAGING_DIR/.env"
readonly PROJECT="iserve-staging"
readonly BACKUP_SCRIPT="$STAGING_DIR/backup-db.sh"
readonly RESTORE_DRILL_SCRIPT="$STAGING_DIR/restore-drill.sh"
readonly AUTHORIZED="${STAGING_RESET_AUTHORIZED:-}"
readonly RECOVERY_MODE="${STAGING_RESET_RECOVERY_MODE-backup}"
readonly FORCE="${FORCE:-0}"
readonly STORAGE_PURGE="${STORAGE_PURGE:-0}"

compose() {
  docker compose -p "$PROJECT" --project-directory "$STAGING_DIR" \
    --file "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}
fail() {
  printf 'Staging reset refused: %s\n' "$1" >&2
  exit 1
}

[[ "$AUTHORIZED" == "1" ]] || fail 'STAGING_RESET_AUTHORIZED=1 is required'
[[ "$RECOVERY_MODE" == "backup" || "$RECOVERY_MODE" == "disposable" ]] ||
  fail 'STAGING_RESET_RECOVERY_MODE must be backup or disposable'
[[ "$FORCE" =~ ^[01]$ ]] || fail 'FORCE must be 0 or 1'
[[ "$STORAGE_PURGE" =~ ^[01]$ ]] || fail 'STORAGE_PURGE must be 0 or 1'
if [[ "$RECOVERY_MODE" == "disposable" && "$STORAGE_PURGE" != "1" ]]; then
  fail 'STAGING_RESET_RECOVERY_MODE=disposable requires STORAGE_PURGE=1'
fi
[[ "$(hostname -s)" == "$EXPECTED_HOST" ]] || fail "unexpected host $(hostname -s)"
[[ -f "$COMPOSE_FILE" && -f "$ENV_FILE" ]] || fail 'staging Compose or .env is missing'
[[ "$(stat -c '%a' "$ENV_FILE")" == "600" ]] || fail 'staging .env must have mode 600'
if [[ "$RECOVERY_MODE" == "backup" ]]; then
  [[ -f "$BACKUP_SCRIPT" ]] || fail "missing $BACKUP_SCRIPT (deploy backup prerequisite)"
  [[ -f "$RESTORE_DRILL_SCRIPT" ]] || fail "missing $RESTORE_DRILL_SCRIPT (deploy backup prerequisite)"
fi
[[ "$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' iserve-staging-db 2>/dev/null)" == "$PROJECT" ]] || fail 'database container is not from the staging Compose project'
[[ "$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.service" }}' iserve-staging-db 2>/dev/null)" == 'db' ]] || fail 'staging database container identity is invalid'
# A hard kill or lost SSH session can leave an old wrapper copy in /tmp. The
# wrapper removes its own file on normal exit, so a copy older than a day is
# stale. Only files matching this reset's prefix are touched.
find /tmp -maxdepth 1 -type f -name 'iserve-db-reset-staging-*.sh' -mtime +0 -delete 2>/dev/null || true
compose up -d --wait db garage
# The application services depend on a healthy Garage. Resolve its image before
# the destructive step so a missing image cannot strand a wiped database.
garage_image="$(compose config --images | grep -E '(^|/)garage:' | head -n 1 || true)"
[[ -n "$garage_image" ]] || fail 'garage image is not declared in the staging Compose file'
if ! docker image inspect "$garage_image" >/dev/null 2>&1; then
  compose pull garage >/dev/null 2>&1 || fail "could not pull $garage_image"
fi
compose run --rm --no-deps -T app bun -e '
  for (const file of [
    "scripts/database/reset.ts",
    "scripts/database/migrate.ts",
    "scripts/database/staging-reset.ts",
    "scripts/database/staging-init.ts",
    "scripts/database/seed.ts",
    "scripts/database/seed-legal-documents.ts",
    "scripts/storage/purge-staging-bucket.ts",
  ]) {
    if (!Bun.file(file).size) {
      console.error(`Staging reset requires ${file} in the deployed app image`);
      process.exit(1);
    }
  }
'
[[ "$(compose ps -q db)" != '' ]] || fail 'staging database service is not running'
if [[ "$STORAGE_PURGE" == "1" ]]; then
  worker_id="$(compose --profile full ps -q worker | head -n 1 || true)"
  [[ -n "$worker_id" ]] || fail 'staging worker container is required for temporary evidence cleanup'
  worker_mount="$(docker inspect -f '{{range .Mounts}}{{if and (eq .Type "volume") (eq .Name "iserve-staging-tmp-evidence") (eq .Destination "/var/lib/iserve/tmp-evidence")}}ok{{end}}{{end}}' "$worker_id" 2>/dev/null || true)"
  [[ "$worker_mount" == "ok" ]] ||
    fail 'staging worker does not mount iserve-staging-tmp-evidence at /var/lib/iserve/tmp-evidence'
fi

# Verify target, deployment profile and live ownership markers before asking
# the operator to confirm or running the fresh backup prerequisite.
plan_json="$(compose run --rm --no-deps -T \
  -e STAGING_RESET_AUTHORIZED=1 \
  -e STAGING_RESET_RECOVERY_MODE="$RECOVERY_MODE" \
  -e STAGING_RESET_STORAGE_PURGE="$STORAGE_PURGE" \
  app bun scripts/database/staging-reset.ts --plan)" ||
  fail 'staging reset target/ownership preflight failed'
fingerprint="$(printf '%s\n' "$plan_json" | grep -o '"fingerprint": "[0-9a-f]*"' | head -n 1 | cut -d'"' -f4 || true)"
[[ "$fingerprint" =~ ^[0-9a-f]{24}$ ]] || fail 'could not read target fingerprint from reset plan'
target_display="$(printf '%s\n' "$plan_json" | grep -o '"display": "[^"]*"' | head -n 1 | cut -d'"' -f4 || true)"
if [[ "$RECOVERY_MODE" == "disposable" ]]; then
  printf '%s\n' "$plan_json" | grep -q '"executable": true' ||
    fail 'staging disposable reset plan is not executable'
fi

if [[ "$RECOVERY_MODE" == "disposable" ]]; then
  printf 'Staging disposable reset: no database backup or restore point will be created.\n'
fi
if [[ "$FORCE" != "1" ]]; then
  [[ -t 0 ]] || fail 'non-interactive run needs FORCE=1'
  printf '\nThis wipes staging database iserve_staging: every user, result and content row.\n'
  printf 'It does not seed data; staging initialization is a separate command.\n'
  printf 'Target: %s\n' "${target_display:-staging}"
  printf 'Fingerprint: %s\n' "$fingerprint"
  if [[ "$RECOVERY_MODE" == "disposable" ]]; then
    printf 'No database backup or restore point will be created.\n'
    printf 'STORAGE_PURGE=%s (1 purges every staging asset object).\n' "$STORAGE_PURGE"
    printf 'Type "delete iserve_staging without backup" to continue: '
    IFS= read -r confirmation
    [[ "$confirmation" == "delete iserve_staging without backup" ]] ||
      fail 'confirmation did not match'
  else
    printf 'A fresh encrypted backup and restore drill run before the destructive step.\n'
    printf 'STORAGE_PURGE=%s (1 purges every staging asset object).\n' "$STORAGE_PURGE"
    printf 'Type "yes" to continue: '
    IFS= read -r confirmation
    [[ "$confirmation" == "yes" ]] || fail 'confirmation did not match'
  fi
fi

services_stopped=0
on_exit() {
  local status=$?
  if [[ $status -ne 0 && $services_stopped -eq 1 ]]; then
    compose --profile full up -d garage app realtime worker || true
  fi
  exit "$status"
}
trap on_exit EXIT

compose --profile full stop app realtime worker
services_stopped=1

# Backup is mandatory only for the explicit backup recovery mode. Disposable
# mode skips dump and drill but keeps every target, ownership and confirmation
# guard in place.
backup_key=""
if [[ "$RECOVERY_MODE" == "backup" ]]; then
  export COMPOSE_PROJECT_NAME="$PROJECT"
  cd "$STAGING_DIR"
  backup_output="$(bash "$BACKUP_SCRIPT" --env staging)" ||
    fail 'staging backup failed; refusing reset'
  backup_key="$(printf '%s\n' "$backup_output" | sed -n 's/^BACKUP_OBJECT_KEY=//p' | tail -n 1)"
  [[ "$backup_key" =~ ^db-backups/staging/[A-Za-z0-9._-]+\.dump\.enc$ ]] ||
    fail 'backup did not report a safe BACKUP_OBJECT_KEY'
  drill_output="$(bash "$RESTORE_DRILL_SCRIPT" --env staging --key "$backup_key")" ||
    fail 'restore drill failed; refusing reset'
  printf '%s\n' "$drill_output" | grep -q 'RESTORE_DRILL_PASS' ||
    fail 'restore drill did not report RESTORE_DRILL_PASS'
  printf 'Encrypted backup %s verified by restore drill.\n' "$backup_key"
else
  printf 'Skipping database backup and restore drill for disposable staging reset.\n'
fi

reset_env=(
  -e STAGING_RESET_AUTHORIZED=1
  -e STAGING_RESET_RECOVERY_MODE="$RECOVERY_MODE"
  -e STAGING_RESET_STORAGE_PURGE="$STORAGE_PURGE"
)
if [[ "$RECOVERY_MODE" == "backup" ]]; then
  reset_env+=(
    -e STAGING_RESET_BACKUP_OBJECT_KEY="$backup_key"
    -e STAGING_RESET_BACKUP_VERIFIED=RESTORE_DRILL_PASS
  )
else
  reset_env+=(
    -e STAGING_RESET_BACKUP_OBJECT_KEY=
    -e STAGING_RESET_BACKUP_VERIFIED=
  )
fi
compose run --rm --no-deps -T "${reset_env[@]}" \
  app bun scripts/database/staging-reset.ts \
  --execute --confirm-fingerprint "$fingerprint"

if [[ "$STORAGE_PURGE" == "1" ]]; then
  compose --profile full run --rm --no-deps -T worker bun -e '
    import { readdirSync, rmSync } from "node:fs";
    const directory = "/var/lib/iserve/tmp-evidence";
    for (const name of readdirSync(directory)) {
      rmSync(`${directory}/${name}`, { recursive: true, force: true });
    }
    if (readdirSync(directory).length !== 0) {
      console.error("Temporary evidence directory is still not empty");
      process.exit(1);
    }
    console.log("Cleared temporary evidence.");
  '
fi

compose --profile full up -d --wait garage app realtime worker
services_stopped=0
compose exec -T app bun -e '
  for (const path of ["/api/health", "/api/health/ready"]) {
    const response = await fetch(`http://127.0.0.1:3000${path}`);
    if (!response.ok) {
      console.error(`${path} failed with HTTP ${response.status}`);
      process.exit(1);
    }
    console.log(`${path} -> ${response.status}`);
  }
'
[[ "$(compose --profile full ps -q --status running worker)" != '' ]] || fail 'staging worker did not start'
printf '\nStaging reset complete. Ownership markers were cleared.\n'
printf 'Run staging initialization separately to provision the QA Lecturer/Student and shared content.\n'
