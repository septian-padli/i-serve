#!/usr/bin/env bash
set -euo pipefail

# Back up, verify, or restore staging Garage asset objects to a dedicated
# off-host backup target. Usage:
#   bash deploy/scripts/backup-assets.sh [--env staging|production]
#     [--action backup|verify|restore] [--manifest-key <key>]

ENV_NAME=""
ACTION="backup"
MANIFEST_KEY=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --env)
      ENV_NAME="${2:-}"
      shift 2
      ;;
    --action)
      ACTION="${2:-}"
      shift 2
      ;;
    --manifest-key)
      MANIFEST_KEY="${2:-}"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

case "$ACTION" in
  backup|verify|restore) ;;
  *)
    echo "Invalid --action: $ACTION (expected backup, verify, or restore)" >&2
    exit 1
    ;;
esac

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
  staging) EXPECTED_PROJECT="iserve-staging" ;;
  production) EXPECTED_PROJECT="iserve-production" ;;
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

if [[ "${ASSET_STORAGE_DRIVER:-}" != "s3" ]]; then
  echo "Error: ASSET_STORAGE_DRIVER must be s3 for Garage asset backup" >&2
  exit 1
fi
for var in S3_ENDPOINT S3_BUCKET BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY; do
  if [[ -z "${!var:-}" ]]; then
    echo "Error: $var is required for asset backup (asset S3 fallback is not allowed)" >&2
    exit 1
  fi
done
backup_endpoint_normalized="$(lowercase "${BACKUP_S3_ENDPOINT%/}")"
asset_endpoint_normalized="$(lowercase "${S3_ENDPOINT%/}")"
if [[ "$BACKUP_S3_BUCKET" == "$S3_BUCKET" ]]; then
  echo "Error: backup bucket must differ from the asset bucket" >&2
  exit 1
fi
if [[ "$ENV_NAME" == "staging" && "$backup_endpoint_normalized" == "$asset_endpoint_normalized" ]]; then
  echo "Error: staging backup endpoint must differ from the staged asset endpoint" >&2
  exit 1
fi

compose() {
  docker compose --profile full -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

EXEC_ENV_ARGS=()
for var in ASSET_STORAGE_DRIVER S3_ENDPOINT S3_REGION S3_BUCKET S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY S3_FORCE_PATH_STYLE BACKUP_S3_ENDPOINT BACKUP_S3_REGION BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY BACKUP_S3_FORCE_PATH_STYLE; do
  if [[ -n "${!var:-}" ]]; then
    export "$var"
    EXEC_ENV_ARGS+=(-e "$var")
  fi
done

script_args=(scripts/storage/backup-garage-assets.ts "$ACTION" --env "$ENV_NAME")
if [[ -n "$MANIFEST_KEY" ]]; then
  script_args+=(--manifest-key "$MANIFEST_KEY")
fi

compose exec -T ${EXEC_ENV_ARGS[@]+"${EXEC_ENV_ARGS[@]}"} app bun "${script_args[@]}"
