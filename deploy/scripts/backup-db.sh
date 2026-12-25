#!/usr/bin/env bash
set -euo pipefail
umask 077

# Encrypted PostgreSQL backup to off-host S3/Cloudflare R2 (SYS-24, ADR-024).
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

DIR_NAME="$(basename "$PWD")"
if [[ -z "$ENV_NAME" ]]; then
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

if [[ ( "$DIR_NAME" == "staging" || "$DIR_NAME" == "production" ) && "$DIR_NAME" != "$ENV_NAME" ]]; then
  echo "Error: --env $ENV_NAME does not match deploy directory $DIR_NAME" >&2
  exit 1
fi

case "$ENV_NAME" in
  staging)
    EXPECTED_PROJECT="iserve-staging"
    EXPECTED_DB="iserve_staging"
    ;;
  production)
    EXPECTED_PROJECT="iserve-production"
    EXPECTED_DB="iserve_prod"
    ;;
esac

COMPOSE_FILE="$PWD/compose.yaml"
ENV_FILE="$PWD/.env"

file_mode() {
  if stat -c '%a' "$1" >/dev/null 2>&1; then
    stat -c '%a' "$1"
  else
    stat -f '%Lp' "$1"
  fi
}

require_private_file() {
  local file="$1" label="$2"
  if [[ ! -f "$file" || -L "$file" ]]; then
    echo "Error: $label must be a regular file: $file" >&2
    exit 1
  fi
  if [[ ! -O "$file" ]]; then
    echo "Error: $label must be owned by the current user: $file" >&2
    exit 1
  fi
  local mode
  mode="$(file_mode "$file")"
  local last3="${mode: -3}"
  if [[ "$last3" != "600" && "$last3" != "400" ]]; then
    echo "Error: $label must have mode 600 or 400 (got $mode): $file" >&2
    exit 1
  fi
}

lowercase() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]'
}

if [[ ! -f "$COMPOSE_FILE" || -L "$COMPOSE_FILE" ]]; then
  echo "Error: compose.yaml must be a regular file: $COMPOSE_FILE" >&2
  exit 1
fi
require_private_file "$ENV_FILE" ".env"
if [[ -e "$PWD/.backup.env" || -L "$PWD/.backup.env" ]]; then
  require_private_file "$PWD/.backup.env" ".backup.env"
fi

set -a
# shellcheck disable=SC1091
source ".env"
if [[ -f ".backup.env" ]]; then
  # shellcheck disable=SC1091
  source ".backup.env"
fi
set +a

compose_name="$(sed -n 's/^name:[[:space:]]*//p' "$COMPOSE_FILE" | head -n 1 | tr -d " \"'" | tr -d '\r')"
if [[ "$compose_name" != "$EXPECTED_PROJECT" ]]; then
  echo "Error: compose.yaml project name '$compose_name' does not match expected '$EXPECTED_PROJECT'" >&2
  exit 1
fi

if [[ -z "${POSTGRES_USER:-}" || -z "${POSTGRES_DB:-}" ]]; then
  echo "Error: POSTGRES_USER and POSTGRES_DB are required in .env" >&2
  exit 1
fi
if [[ "$POSTGRES_DB" != "$EXPECTED_DB" ]]; then
  echo "Error: POSTGRES_DB '$POSTGRES_DB' does not match expected '$EXPECTED_DB' for $ENV_NAME" >&2
  exit 1
fi

database_url="${DATABASE_URL:-}"
if [[ ! "$database_url" =~ ^postgres(ql)?:// ]]; then
  echo "Error: DATABASE_URL must be a PostgreSQL URL" >&2
  exit 1
fi
url_without_scheme="${database_url#*://}"
url_host_part="${url_without_scheme#*@}"
url_host_port="${url_host_part%%/*}"
url_db="${url_host_part#*/}"
url_db="${url_db%%\?*}"
if [[ "$url_host_port" != "db:5432" || "$url_db" != "$EXPECTED_DB" ]]; then
  echo "Error: DATABASE_URL target must be db:5432/$EXPECTED_DB for $ENV_NAME" >&2
  exit 1
fi

if [[ -z "${BACKUP_PASSPHRASE:-}" || "${#BACKUP_PASSPHRASE}" -lt 16 ]]; then
  echo "BACKUP_PASSPHRASE must be set (length >= 16)" >&2
  exit 1
fi

if [[ "$ENV_NAME" == "staging" ]]; then
  for var in BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY; do
    if [[ -z "${!var:-}" ]]; then
      echo "Error: $var is required for staging backup (asset S3 fallback is not allowed)" >&2
      exit 1
    fi
  done
  if [[ -z "${S3_ENDPOINT:-}" || -z "${S3_BUCKET:-}" ]]; then
    echo "Error: S3_ENDPOINT and S3_BUCKET are required to prove staging backup separation" >&2
    exit 1
  fi
  backup_endpoint_normalized="$(lowercase "${BACKUP_S3_ENDPOINT%/}")"
  asset_endpoint_normalized="$(lowercase "${S3_ENDPOINT%/}")"
  if [[ "$BACKUP_S3_BUCKET" == "$S3_BUCKET" || "$backup_endpoint_normalized" == "$asset_endpoint_normalized" ]]; then
    echo "Error: staging backup S3 target must differ from asset S3 endpoint and bucket" >&2
    exit 1
  fi
  export BACKUP_S3_REGION="${BACKUP_S3_REGION:-auto}"
  export BACKUP_S3_FORCE_PATH_STYLE="${BACKUP_S3_FORCE_PATH_STYLE:-false}"
fi

compose() {
  docker compose --profile full -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

db_cid="$(compose ps -q db)"
if [[ -z "$db_cid" ]]; then
  echo "Error: database service is not running for $EXPECTED_PROJECT" >&2
  exit 1
fi
db_project="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "$db_cid")"
db_service="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.service"}}' "$db_cid")"
if [[ "$db_project" != "$EXPECTED_PROJECT" || "$db_service" != "db" ]]; then
  echo "Error: running database container does not belong to Compose project $EXPECTED_PROJECT service db" >&2
  exit 1
fi

RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
if [[ ! "$RETENTION_DAYS" =~ ^[1-9][0-9]*$ ]]; then
  echo "Error: BACKUP_RETENTION_DAYS must be a positive integer" >&2
  exit 1
fi
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OBJECT_KEY="db-backups/${ENV_NAME}/${TIMESTAMP}.dump.enc"

TMP_ENC="$(mktemp "${TMPDIR:-/tmp}/iserve-db-backup-XXXXXX.dump.enc")"
chmod 600 "$TMP_ENC"
cleanup() {
  rm -f "$TMP_ENC"
}
trap cleanup EXIT

export BACKUP_PASSPHRASE

# Dump PostgreSQL only (never include /var/lib/iserve/tmp-evidence audio).
compose exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  --format=custom --no-owner --no-acl \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt \
    -pass env:BACKUP_PASSPHRASE -out "$TMP_ENC"

if [[ ! -s "$TMP_ENC" ]]; then
  echo "Error: encrypted backup file is empty; aborting upload" >&2
  exit 1
fi

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  else
    shasum -a 256 "$1" | awk '{print $1}'
  fi
}
LOCAL_SHA="$(sha256_file "$TMP_ENC")"
LOCAL_BYTES="$(wc -c < "$TMP_ENC" | tr -d '[:space:]')"

EXEC_ENV_ARGS=()
for var in BACKUP_S3_ENDPOINT BACKUP_S3_REGION BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY BACKUP_S3_FORCE_PATH_STYLE; do
  if [[ -n "${!var:-}" ]]; then
    export "$var"
    EXEC_ENV_ARGS+=(-e "$var")
  fi
done

put_output="$(compose exec -T ${EXEC_ENV_ARGS[@]+"${EXEC_ENV_ARGS[@]}"} app bun scripts/storage/backup-object.ts put \
  --env "$ENV_NAME" --key "$OBJECT_KEY" < "$TMP_ENC")"
remote_sha="$(printf '%s' "$put_output" | sed -n 's/.*"sha256"[[:space:]]*:[[:space:]]*"\([0-9a-f]\{64\}\)".*/\1/p' | head -n 1)"
remote_bytes="$(printf '%s' "$put_output" | sed -n 's/.*"bytes"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' | head -n 1)"
if [[ "$remote_sha" != "$LOCAL_SHA" || "$remote_bytes" != "$LOCAL_BYTES" ]]; then
  echo "Error: uploaded backup checksum or size did not match the local encrypted backup" >&2
  exit 1
fi

compose exec -T ${EXEC_ENV_ARGS[@]+"${EXEC_ENV_ARGS[@]}"} app bun scripts/storage/backup-object.ts prune \
  --env "$ENV_NAME" --retention-days "$RETENTION_DAYS" >/dev/null

echo "BACKUP_ENV=$ENV_NAME"
echo "BACKUP_DB=$POSTGRES_DB"
echo "BACKUP_OBJECT_KEY=$OBJECT_KEY"
echo "BACKUP_SHA256=$LOCAL_SHA"
echo "BACKUP_BYTES=$LOCAL_BYTES"
