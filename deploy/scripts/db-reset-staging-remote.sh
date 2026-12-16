#!/usr/bin/env bash
set -euo pipefail
umask 077

readonly EXPECTED_HOST="iserve"
readonly STAGING_DIR="/opt/iserve/staging"
readonly COMPOSE_FILE="$STAGING_DIR/compose.yaml"
readonly ENV_FILE="$STAGING_DIR/.env"
readonly PROJECT="iserve-staging"
# Optional encrypted dump. Staging holds only synthetic demo data, so the
# default reset keeps no copy; BACKUP=1 enables the on-host encrypted dump.
readonly BACKUP_DIR="$STAGING_DIR/.reset-backups"
readonly FORCE="${FORCE:-0}"
readonly BACKUP="${BACKUP:-0}"

compose() {
  docker compose -p "$PROJECT" --project-directory "$STAGING_DIR" \
    --file "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}
fail() {
  printf 'Staging reset refused: %s\n' "$1" >&2
  exit 1
}

[[ "$FORCE" =~ ^[01]$ ]] || fail 'FORCE must be 0 or 1'
[[ "$BACKUP" =~ ^[01]$ ]] || fail 'BACKUP must be 0 or 1'
[[ "$(hostname -s)" == "$EXPECTED_HOST" ]] || fail "unexpected host $(hostname -s)"
[[ -f "$COMPOSE_FILE" && -f "$ENV_FILE" ]] || fail 'staging Compose or .env is missing'
[[ "$(stat -c '%a' "$ENV_FILE")" == "600" ]] || fail 'staging .env must have mode 600'
[[ "$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' iserve-staging-db 2>/dev/null)" == "$PROJECT" ]] || fail 'database container is not from the staging Compose project'
[[ "$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.service" }}' iserve-staging-db 2>/dev/null)" == 'db' ]] || fail 'staging database container identity is invalid'
# A hard kill or lost SSH session can leave an old wrapper copy in /tmp. The
# wrapper removes its own file on normal exit, so a copy older than a day is
# stale. Only files matching this reset's prefix are touched.
find /tmp -maxdepth 1 -type f -name 'iserve-db-reset-staging-*.sh' -mtime +0 -delete 2>/dev/null || true
compose up -d --wait db
# The application services depend on a healthy Garage. Resolve its image before
# the destructive step so a missing image cannot strand a wiped database.
garage_image="$(compose config --images | grep -E '(^|/)garage:' | head -n 1 || true)"
[[ -n "$garage_image" ]] || fail 'garage image is not declared in the staging Compose file'
if ! docker image inspect "$garage_image" >/dev/null 2>&1; then
  compose pull garage >/dev/null 2>&1 || fail "could not pull $garage_image"
fi
compose run --rm --no-deps app bun -e '
  const target = new URL(process.env.DATABASE_URL ?? "");
  if (process.env.NODE_ENV !== "production" || target.hostname !== "db" || target.port !== "5432" || target.pathname !== "/iserve_staging") {
    console.error("Staging reset refused: app database target is not db:5432/iserve_staging");
    process.exit(1);
  }
  for (const file of ["scripts/database/reset.ts", "scripts/database/seed.ts", "scripts/database/seed-accounts.ts", "scripts/storage/purge-staging-bucket.ts"]) {
    if (!Bun.file(file).size) {
      console.error(`Staging reset requires ${file} in the deployed app image`);
      process.exit(1);
    }
  }
'
[[ "$(compose ps -q db)" != '' ]] || fail 'staging database service is not running'

if [[ "$FORCE" != "1" ]]; then
  [[ -t 0 ]] || fail 'non-interactive run needs FORCE=1'
  printf '\nThis wipes database iserve_staging: every user, result and content row.\n'
  printf 'Staging is a public synthetic demo; the local seed accounts are recreated.\n'
  printf 'Type "yes" to continue: '
  IFS= read -r confirmation
  [[ "$confirmation" == "yes" ]] || fail 'confirmation did not match'
fi

backup_file=''
backup_passphrase=''
if [[ "$BACKUP" == "1" ]]; then
  [[ -t 0 ]] || fail 'BACKUP=1 needs an interactive passphrase prompt'
  mkdir -p "$BACKUP_DIR"
  [[ ! -L "$BACKUP_DIR" ]] || fail 'backup directory must not be a symlink'
  chmod 700 "$BACKUP_DIR"
  if find "$BACKUP_DIR" -maxdepth 1 -type f -name '*.dump.gpg' -print -quit | grep -q .; then
    fail "archive the existing encrypted backup outside the VPS before creating another: $BACKUP_DIR"
  fi
  printf 'Backup passphrase (16+ characters): '
  IFS= read -r -s backup_passphrase
  printf '\nConfirm backup passphrase: '
  IFS= read -r -s backup_passphrase_confirm
  printf '\n'
  [[ ${#backup_passphrase} -ge 16 ]] || fail 'backup passphrase must contain at least 16 characters'
  [[ "$backup_passphrase" == "$backup_passphrase_confirm" ]] || fail 'backup passphrases do not match'
  unset backup_passphrase_confirm
  backup_file="$BACKUP_DIR/staging-before-reset-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg"
fi

services_stopped=0
on_exit() {
  local status=$?
  unset backup_passphrase
  if [[ $status -ne 0 && $services_stopped -eq 1 ]]; then
    compose --profile full up -d garage app realtime worker || true
  fi
  if [[ $status -ne 0 && -n "$backup_file" && -f "$backup_file" ]]; then
    printf 'Encrypted pre-reset dump retained at %s\n' "$backup_file" >&2
  fi
  exit "$status"
}
trap on_exit EXIT

compose --profile full stop app realtime worker
services_stopped=1

if [[ -n "$backup_file" ]]; then
  compose exec -T db sh -c 'exec pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' |
    gpg --batch --pinentry-mode loopback --symmetric --cipher-algo AES256 \
      --s2k-digest-algo SHA512 --passphrase-fd 3 --output "$backup_file" \
      3<<<"$backup_passphrase"
  chmod 600 "$backup_file"
  gpg --batch --pinentry-mode loopback --decrypt --passphrase-fd 3 "$backup_file" \
    3<<<"$backup_passphrase" |
    compose exec -T db pg_restore --list >/dev/null
  unset backup_passphrase
  printf 'Encrypted and readable database dump: %s\n' "$backup_file"
fi

# A reset orphans every temporary evidence file and stored asset because the
# rows that referenced them are deleted. Purge both before reseeding so the
# fresh demo cannot inherit objects from the previous dataset. Encrypted
# backups are never deleted here: the BACKUP_DIR guard above requires an
# operator to archive them outside the VPS before creating another one.
# tmp_evidence is mounted on realtime and worker only (ADR-040), never app.
compose --profile full run --rm --no-deps worker sh -c '
  dir="${TEMPORARY_EVIDENCE_DIR:-}"
  case "$dir" in
    /var/lib/iserve/*) ;;
    *) echo "Staging reset refused: unexpected evidence dir: $dir" >&2; exit 1 ;;
  esac
  if [ -d "$dir" ]; then
    find "$dir" -mindepth 1 -delete
  fi
'
compose run --rm --no-deps -e ISERVE_STAGING_STORAGE_PURGE=1 \
  app bun scripts/storage/purge-staging-bucket.ts

compose run --rm --no-deps app bun scripts/database/reset.ts --staging
compose run --rm --no-deps app bun scripts/database/seed.ts --confirm
compose run --rm --no-deps app bun scripts/database/seed-accounts.ts --staging
# The demonstration banners are part of the synthetic demo: seed them after the
# accounts (the earliest active Lecturer owns them) and upload to staging Garage.
compose run --rm --no-deps app bun scripts/database/seed-banners.ts --staging
compose --profile full up -d --wait garage app realtime worker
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
printf '\nStaging reset complete: https://dev.i-serve.web.id\n'
printf 'Lecturer: dosen@example.com / password123\n'
printf 'Student : mahasiswa@example.com / password123\n'
printf 'Three demonstration banners were seeded into staging Garage.\n'
