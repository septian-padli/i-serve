#!/usr/bin/env bash
set -euo pipefail

# Encrypted PostgreSQL backup to S3/Cloudflare R2 (SYS-24, ADR-024).
# Usage: bash deploy/scripts/backup-db.sh [--env staging|production]

ENV_NAME=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --env)
      ENV_NAME="${2:-}"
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

if [[ "$ENV_NAME" != "staging" && "$ENV_NAME" != "production" ]]; then
  echo "Invalid --env: $ENV_NAME (expected staging or production)" >&2
  exit 1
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

RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OBJECT_KEY="db-backups/${ENV_NAME}/${TIMESTAMP}.dump.enc"

TMP_ENC="$(mktemp /tmp/iserve-db-backup-XXXXXX.dump.enc)"
chmod 600 "$TMP_ENC"
cleanup() {
  rm -f "$TMP_ENC"
}
trap cleanup EXIT

export BACKUP_PASSPHRASE

# Dump PostgreSQL only (never include /var/lib/iserve/tmp-evidence audio).
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE -out "$TMP_ENC"

if [[ ! -s "$TMP_ENC" ]]; then
  echo "Encrypted backup file is empty; aborting upload" >&2
  exit 1
fi

EXEC_ENV_ARGS=()
for var in BACKUP_S3_ENDPOINT BACKUP_S3_REGION BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY BACKUP_S3_FORCE_PATH_STYLE; do
  if [[ -n "${!var:-}" ]]; then
    EXEC_ENV_ARGS+=(-e "${var}=${!var}")
  fi
done

docker compose exec -T "${EXEC_ENV_ARGS[@]}" app bun scripts/storage/backup-object.ts put \
  --env "$ENV_NAME" --key "$OBJECT_KEY" < "$TMP_ENC"

docker compose exec -T "${EXEC_ENV_ARGS[@]}" app bun scripts/storage/backup-object.ts prune \
  --env "$ENV_NAME" --retention-days "$RETENTION_DAYS"
