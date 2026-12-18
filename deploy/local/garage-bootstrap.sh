#!/bin/sh
set -eu

# Verifies the local Garage instance created by the compose native bootstrap.
# No longer required before starting Garage: `garage-dev` runs
# `server --single-node --default-bucket`, which creates or verifies the
# single-node layout, the access key and the bucket from the GARAGE_DEFAULT_*
# values on every start, and re-applies read/write/owner on the bucket.
#
# This script is kept for diagnosis and recovery: it checks the cluster is
# healthy and that the configured bucket is reachable with the configured key.
# It never creates or mutates cluster state.
#
# Recovery when S3_SECRET_ACCESS_KEY changed for an existing key id: Garage
# refuses to rebind the id and the container exits with
#   Error: Access key ... is associated with a secret key different than the one
#   given in GARAGE_DEFAULT_SECRET_KEY
# Restore the previous secret, rotate to a new S3_ACCESS_KEY_ID instead, or
# discard the local volumes (deletes local assets):
#   docker compose down garage-dev
#   docker volume rm "${COMPOSE_PROJECT_NAME:-iserve-foundation}-garage-meta" \
#     "${COMPOSE_PROJECT_NAME:-iserve-foundation}-garage-data"
#   docker compose up -d --wait garage-dev

set -a
. "${GARAGE_ENV_FILE:-./.env}"
set +a

for name in S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY S3_BUCKET; do
  eval "value=\${$name:-}"
  if [ -z "$value" ]; then
    echo "Missing $name in .env; fill the storage block from .env.example." >&2
    exit 1
  fi
done

GARAGE="docker compose exec -T garage-dev /garage -c /etc/garage.toml"

attempt=0
until $GARAGE health >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -gt 60 ]; then
    echo "garage-dev is not healthy after 60s. Recent logs:" >&2
    docker compose logs --tail 30 garage-dev >&2 || true
    echo "Fix the compose configuration or storage settings, then retry." >&2
    exit 1
  fi
  sleep 1
done

BUCKET_INFO=$($GARAGE bucket info "$S3_BUCKET" 2>&1) || {
  echo "Bucket $S3_BUCKET is missing on garage-dev." >&2
  echo "Check that S3_BUCKET matches the bucket the native bootstrap created." >&2
  exit 1
}

if ! printf '%s\n' "$BUCKET_INFO" | grep -F "RWO" | grep -qF "$S3_ACCESS_KEY_ID"; then
  echo "Key $S3_ACCESS_KEY_ID has no read/write/owner access to $S3_BUCKET." >&2
  echo "Check S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, then restart garage-dev." >&2
  exit 1
fi

echo "garage-verify: cluster healthy; bucket $S3_BUCKET reachable with key $S3_ACCESS_KEY_ID"
