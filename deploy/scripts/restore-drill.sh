#!/usr/bin/env bash
set -euo pipefail

# Non-destructive restore drill into a disposable PostgreSQL database (SYS-24).
# Usage: bash deploy/scripts/restore-drill.sh [--env staging|production] [--key <objectKey>]

ENV_NAME=""
OBJECT_KEY=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --env)
      ENV_NAME="${2:-}"
      shift 2
      ;;
    --key)
      OBJECT_KEY="${2:-}"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

if [[ -z "$ENV_NAME" ]]; then
  DIR_NAME="$(basename "$PWD")"
  if [[ "$DIR_NAME" == "staging" || "$DIR_NAME" == "production" ]]; then
    ENV_NAME="$DIR_NAME"
  else
    echo "Specify --env staging|production or run from /opt/iserve/{staging,production}" >&2
    exit 1
  fi
fi

set -a
if [[ -f ".env" ]]; then
  # shellcheck disable=SC1091
  source ".env"
fi
if [[ -f ".backup.env" ]]; then
  # shellcheck disable=SC1091
  source ".backup.env"
fi
set +a

if [[ -z "${BACKUP_PASSPHRASE:-}" || "${#BACKUP_PASSPHRASE}" -lt 16 ]]; then
  echo "BACKUP_PASSPHRASE must be set (length >= 16)" >&2
  exit 1
fi

DRILL_DB="iserve_restore_drill"
TMP_ENC="$(mktemp /tmp/iserve-restore-enc-XXXXXX.dump.enc)"
TMP_DUMP="$(mktemp /tmp/iserve-restore-dec-XXXXXX.dump)"
chmod 600 "$TMP_ENC" "$TMP_DUMP"

cleanup() {
  rm -f "$TMP_ENC" "$TMP_DUMP"
  docker compose exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d postgres -c \"DROP DATABASE IF EXISTS ${DRILL_DB};\"" >/dev/null 2>&1 || true
}
trap cleanup EXIT

export BACKUP_PASSPHRASE

EXEC_ENV_ARGS=()
for var in BACKUP_S3_ENDPOINT BACKUP_S3_REGION BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY BACKUP_S3_FORCE_PATH_STYLE; do
  if [[ -n "${!var:-}" ]]; then
    EXEC_ENV_ARGS+=(-e "${var}=${!var}")
  fi
done

if [[ -n "$OBJECT_KEY" ]]; then
  docker compose exec -T "${EXEC_ENV_ARGS[@]}" app bun scripts/storage/backup-object.ts get \
    --key "$OBJECT_KEY" > "$TMP_ENC"
else
  docker compose exec -T "${EXEC_ENV_ARGS[@]}" app bun scripts/storage/backup-object.ts get \
    --latest --env "$ENV_NAME" > "$TMP_ENC"
fi

openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$TMP_ENC" -out "$TMP_DUMP"

docker compose exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d postgres -c \"DROP DATABASE IF EXISTS ${DRILL_DB};\" -c \"CREATE DATABASE ${DRILL_DB};\""
docker compose exec -T db sh -c "pg_restore -U \"\$POSTGRES_USER\" -d ${DRILL_DB} --no-owner --no-acl --exit-on-error" < "$TMP_DUMP"
docker compose exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d ${DRILL_DB} -c \"SELECT count(*) AS users FROM app.users; SELECT count(*) AS learning_units FROM app.learning_units; SELECT count(*) AS migrations FROM drizzle.__drizzle_migrations;\""

echo "RESTORE_DRILL_PASS: verified ${DRILL_DB} and cleaned up"
