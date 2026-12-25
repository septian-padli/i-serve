#!/usr/bin/env bash
set -euo pipefail
umask 077

# Non-destructive restore drill into a unique disposable PostgreSQL database (SYS-24).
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

if [[ -n "$OBJECT_KEY" ]]; then
  if [[ ! "$OBJECT_KEY" =~ ^db-backups/${ENV_NAME}/[A-Za-z0-9][A-Za-z0-9._-]*$ || "$OBJECT_KEY" == *".."* ]]; then
    echo "Error: --key must be an object key under db-backups/${ENV_NAME}/" >&2
    exit 1
  fi
fi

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
      echo "Error: $var is required for staging restore (asset S3 fallback is not allowed)" >&2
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
    echo "Error: staging restore S3 target must differ from asset S3 endpoint and bucket" >&2
    exit 1
  fi
  export BACKUP_S3_REGION="${BACKUP_S3_REGION:-auto}"
  export BACKUP_S3_FORCE_PATH_STYLE="${BACKUP_S3_FORCE_PATH_STYLE:-false}"
fi

compose() {
  docker compose --profile full -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

run_psql() {
  local database="$1" sql="$2"
  compose exec -T db psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$database" -tAc "$sql"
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

TMP_ENC="$(mktemp "${TMPDIR:-/tmp}/iserve-restore-enc-XXXXXX.dump.enc")"
TMP_DUMP="$(mktemp "${TMPDIR:-/tmp}/iserve-restore-dec-XXXXXX.dump")"
chmod 600 "$TMP_ENC" "$TMP_DUMP"

DRILL_DB=""
CREATED_DRILL_DB=0

cleanup() {
  rm -f "$TMP_ENC" "$TMP_DUMP"
  if [[ "$CREATED_DRILL_DB" == "1" && -n "$DRILL_DB" ]]; then
    if [[ "$DRILL_DB" =~ ^iserve_drill_${ENV_NAME}_[0-9]+_[0-9]+_[0-9]+$ ]]; then
      run_psql postgres "DROP DATABASE IF EXISTS ${DRILL_DB}" >/dev/null 2>&1 || true
    fi
  fi
}
trap cleanup EXIT

export BACKUP_PASSPHRASE

EXEC_ENV_ARGS=()
for var in BACKUP_S3_ENDPOINT BACKUP_S3_REGION BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY BACKUP_S3_FORCE_PATH_STYLE; do
  if [[ -n "${!var:-}" ]]; then
    export "$var"
    EXEC_ENV_ARGS+=(-e "$var")
  fi
done

if [[ -n "$OBJECT_KEY" ]]; then
  compose exec -T ${EXEC_ENV_ARGS[@]+"${EXEC_ENV_ARGS[@]}"} app bun scripts/storage/backup-object.ts get \
    --key "$OBJECT_KEY" > "$TMP_ENC"
else
  compose exec -T ${EXEC_ENV_ARGS[@]+"${EXEC_ENV_ARGS[@]}"} app bun scripts/storage/backup-object.ts get \
    --latest --env "$ENV_NAME" > "$TMP_ENC"
fi
if [[ ! -s "$TMP_ENC" ]]; then
  echo "Error: downloaded encrypted backup is empty" >&2
  exit 1
fi

openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
  -pass env:BACKUP_PASSPHRASE -in "$TMP_ENC" -out "$TMP_DUMP"
if [[ ! -s "$TMP_DUMP" ]]; then
  echo "Error: decrypted backup is empty" >&2
  exit 1
fi

compose exec -T db pg_restore --list < "$TMP_DUMP" >/dev/null

DRILL_TS="$(date -u +%Y%m%d%H%M%S)"
DRILL_DB="iserve_drill_${ENV_NAME}_${DRILL_TS}_$$_${RANDOM:-0}"
if [[ ! "$DRILL_DB" =~ ^iserve_drill_${ENV_NAME}_[0-9]+_[0-9]+_[0-9]+$ || "${#DRILL_TS}" -ne 14 ]]; then
  echo "Error: could not construct a safe disposable drill database name" >&2
  exit 1
fi
if [[ "${#DRILL_DB}" -gt 63 || "$DRILL_DB" == "$EXPECTED_DB" ]]; then
  echo "Error: disposable drill database identifier is invalid" >&2
  exit 1
fi

existing="$(run_psql postgres "SELECT 1 FROM pg_database WHERE datname = '${DRILL_DB}'" | tr -d '[:space:]')"
if [[ -n "$existing" ]]; then
  echo "Error: chosen disposable drill database already exists; refusing to reuse or drop it" >&2
  exit 1
fi

run_psql postgres "CREATE DATABASE ${DRILL_DB}" >/dev/null
CREATED_DRILL_DB=1

drill_owner="$(run_psql postgres "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = '${DRILL_DB}'" | tr -d '[:space:]')"
if [[ "$drill_owner" != "$POSTGRES_USER" ]]; then
  echo "Error: disposable drill database owner '${drill_owner}' does not match POSTGRES_USER" >&2
  exit 1
fi
drill_tables="$(run_psql "$DRILL_DB" "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')" | tr -d '[:space:]')"
if [[ "$drill_tables" != "0" ]]; then
  echo "Error: disposable drill database is not empty before restore" >&2
  exit 1
fi

compose exec -T db pg_restore -U "$POSTGRES_USER" -d "$DRILL_DB" \
  --no-owner --no-acl --exit-on-error < "$TMP_DUMP"

migrations="$(run_psql "$DRILL_DB" "SELECT count(*) FROM drizzle.__drizzle_migrations" | tr -d '[:space:]')"
users="$(run_psql "$DRILL_DB" "SELECT count(*) FROM app.users" | tr -d '[:space:]')"
units="$(run_psql "$DRILL_DB" "SELECT count(*) FROM app.learning_units" | tr -d '[:space:]')"
tables="$(run_psql "$DRILL_DB" "SELECT count(*) FROM pg_tables WHERE schemaname IN ('drizzle','app')" | tr -d '[:space:]')"

for pair in "migrations:$migrations" "users:$users" "learning_units:$units" "tables:$tables"; do
  label="${pair%%:*}"
  value="${pair#*:}"
  if [[ ! "$value" =~ ^[0-9]+$ ]]; then
    echo "Error: restored count for $label is not an integer" >&2
    exit 1
  fi
done
if [[ "$migrations" -lt 1 ]]; then
  echo "Error: restored database has no Drizzle migration history" >&2
  exit 1
fi
if [[ "$tables" -lt 1 ]]; then
  echo "Error: restored database has no application tables" >&2
  exit 1
fi

if ! run_psql postgres "DROP DATABASE IF EXISTS ${DRILL_DB}" >/dev/null; then
  echo "Error: failed to drop disposable drill database ${DRILL_DB}" >&2
  exit 1
fi
CREATED_DRILL_DB=0

echo "RESTORE_DRILL_COUNTS migrations=$migrations users=$users learning_units=$units tables=$tables"
echo "RESTORE_DRILL_PASS: restored ${OBJECT_KEY:-latest backup for $ENV_NAME} into unique disposable ${DRILL_DB} and dropped it"
