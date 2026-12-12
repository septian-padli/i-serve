#!/usr/bin/env bash
set -euo pipefail
umask 077

readonly EXPECTED_HOST="iserve"
readonly STAGING_DIR="/opt/iserve/staging"
readonly COMPOSE_FILE="$STAGING_DIR/compose.yaml"
readonly ENV_FILE="$STAGING_DIR/.env"
readonly PROJECT="iserve-staging"
readonly RESET_CONFIRMATION="RESET_STAGING_DATABASE:iserve_staging"
# shortcut: the only dump stays on this VPS, upgrade when off-host backup and restore are configured.
readonly BACKUP_DIR="$STAGING_DIR/.reset-backups"

compose() {
  docker compose -p "$PROJECT" --project-directory "$STAGING_DIR" \
    --file "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

fail() {
  printf 'Staging reset refused: %s\n' "$1" >&2
  exit 1
}

[[ "$(hostname -s)" == "$EXPECTED_HOST" ]] || fail "unexpected host $(hostname -s)"
[[ -f "$COMPOSE_FILE" && -f "$ENV_FILE" ]] || fail 'staging Compose or .env is missing'
[[ "$(stat -c '%a' "$ENV_FILE")" == "600" ]] || fail 'staging .env must have mode 600'
[[ "$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' iserve-staging-db 2>/dev/null)" == "$PROJECT" ]] || fail 'database container is not from the staging Compose project'
[[ "$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.service" }}' iserve-staging-db 2>/dev/null)" == 'db' ]] || fail 'staging database container identity is invalid'

compose up -d --wait db
compose run --rm --no-deps app bun -e '
  const target = new URL(process.env.DATABASE_URL ?? "");
  if (process.env.NODE_ENV !== "production" || target.hostname !== "db" || target.port !== "5432" || target.pathname !== "/iserve_staging") {
    console.error("Staging reset refused: app database target is not db:5432/iserve_staging");
    process.exit(1);
  }
  for (const file of ["scripts/database/reset-staging.ts", "scripts/database/seed.ts", "scripts/auth/bootstrap-lecturer.ts"]) {
    if (!Bun.file(file).size) {
      console.error(`Staging reset requires ${file} in the deployed app image`);
      process.exit(1);
    }
  }
'

[[ "$(compose ps -q db)" != '' ]] || fail 'staging database service is not running'
mkdir -p "$BACKUP_DIR"
[[ ! -L "$BACKUP_DIR" ]] || fail 'backup directory must not be a symlink'
chmod 700 "$BACKUP_DIR"
if find "$BACKUP_DIR" -maxdepth 1 -type f -name '*.dump.gpg' -print -quit | grep -q .; then
  fail "archive the existing encrypted backup outside the VPS before creating another: $BACKUP_DIR"
fi

printf '\nThis resets database iserve_staging, deletes its current users/results/content, and seeds synthetic learning content.\n'
printf 'Type "%s" to continue: ' "$RESET_CONFIRMATION"
IFS= read -r confirmation
[[ "$confirmation" == "$RESET_CONFIRMATION" ]] || fail 'confirmation did not match'

printf 'Lecturer email: '
IFS= read -r lecturer_email
[[ "$lecturer_email" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || fail 'lecturer email is invalid'
printf 'Lecturer name: '
IFS= read -r lecturer_name
[[ -n "${lecturer_name//[[:space:]]/}" && ${#lecturer_name} -le 100 ]] || fail 'lecturer name is invalid'
printf 'New Lecturer password (16-128 characters): '
IFS= read -r -s lecturer_password
printf '\nConfirm new password: '
IFS= read -r -s lecturer_password_confirm
printf '\n'
[[ ${#lecturer_password} -ge 16 && ${#lecturer_password} -le 128 ]] || fail 'password must contain 16-128 characters'
[[ "$lecturer_password" == "$lecturer_password_confirm" ]] || fail 'passwords do not match'

printf 'Backup passphrase (16+ characters): '
IFS= read -r -s backup_passphrase
printf '\nConfirm backup passphrase: '
IFS= read -r -s backup_passphrase_confirm
printf '\n'
[[ ${#backup_passphrase} -ge 16 ]] || fail 'backup passphrase must contain at least 16 characters'
[[ "$backup_passphrase" == "$backup_passphrase_confirm" ]] || fail 'backup passphrases do not match'

backup_file="$BACKUP_DIR/staging-before-reset-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg"
services_stopped=0
reset_started=0
on_exit() {
  local status=$?
  unset lecturer_password lecturer_password_confirm backup_passphrase backup_passphrase_confirm
  if [[ $status -ne 0 && $services_stopped -eq 1 && $reset_started -eq 0 ]]; then
    compose --profile full up -d app realtime worker || true
  fi
  if [[ $status -ne 0 && -f "$backup_file" ]]; then
    printf 'Encrypted pre-reset dump retained at %s\n' "$backup_file" >&2
  fi
  exit "$status"
}
trap on_exit EXIT

compose --profile full stop app realtime worker
services_stopped=1
compose exec -T db sh -c 'exec pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' |
  gpg --batch --pinentry-mode loopback --symmetric --cipher-algo AES256 \
    --s2k-digest-algo SHA512 --passphrase-fd 3 --output "$backup_file" \
    3<<<"$backup_passphrase"
chmod 600 "$backup_file"
gpg --batch --pinentry-mode loopback --decrypt --passphrase-fd 3 "$backup_file" \
  3<<<"$backup_passphrase" |
  compose exec -T db pg_restore --list >/dev/null
unset backup_passphrase backup_passphrase_confirm
printf 'Encrypted and readable database dump: %s\n' "$backup_file"

reset_started=1
compose run --rm --no-deps -e "ISERVE_STAGING_RESET_CONFIRMATION=$RESET_CONFIRMATION" app bun scripts/database/reset-staging.ts
compose run --rm --no-deps app bun scripts/database/seed.ts --confirm
export BOOTSTRAP_LECTURER_EMAIL="$lecturer_email"
export BOOTSTRAP_LECTURER_NAME="$lecturer_name"
export BOOTSTRAP_LECTURER_PASSWORD="$lecturer_password"
compose run --rm --no-deps -e BOOTSTRAP_LECTURER_EMAIL -e BOOTSTRAP_LECTURER_NAME \
  -e BOOTSTRAP_LECTURER_PASSWORD app bun scripts/auth/bootstrap-lecturer.ts
unset BOOTSTRAP_LECTURER_EMAIL BOOTSTRAP_LECTURER_NAME BOOTSTRAP_LECTURER_PASSWORD
unset lecturer_password lecturer_password_confirm

compose --profile full up -d --wait app realtime worker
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
printf 'Staging reset complete. Banner seeding was skipped because staging Garage is not provisioned.\n'
printf 'Keep the encrypted dump off the VPS until its restore window is over, then remove it.\n'
