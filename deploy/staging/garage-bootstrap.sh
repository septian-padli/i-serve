#!/bin/sh
set -eu
# Bootstraps the staging Garage instance. Run on the staging VPS from the
# deploy directory (/opt/iserve/staging) after the garage service is up.
# Idempotent: layout, key, bucket and permissions are only created when absent.
set -a
. ./.env
set +a
for name in S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY S3_BUCKET; do
  eval "value=\${$name:-}"
  if [ -z "$value" ]; then
    echo "Missing $name in .env; fill the storage block before bootstrapping." >&2
    exit 1
  fi
done
GARAGE="docker compose -f compose.yaml --env-file .env exec -T garage /garage -c /etc/garage.toml"
attempt=0
until $GARAGE status >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -gt 60 ]; then
    echo "garage did not become ready" >&2
    exit 1
  fi
  sleep 2
done
NODE_ID=$($GARAGE node id -q | cut -d@ -f1)
SHORT_NODE_ID=$(printf '%s' "$NODE_ID" | cut -c1-16)
if ! $GARAGE layout show 2>/dev/null | grep -q "$SHORT_NODE_ID"; then
  $GARAGE layout assign -z dc1 -c 10G "$NODE_ID"
  $GARAGE layout apply --version 1
fi
if ! $GARAGE key list | grep -q "$S3_ACCESS_KEY_ID"; then
  $GARAGE key import --yes "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" -n iserve-staging
fi
if ! $GARAGE bucket list | grep -q "$S3_BUCKET"; then
  $GARAGE bucket create "$S3_BUCKET"
fi
$GARAGE bucket allow --read --write --owner "$S3_BUCKET" --key "$S3_ACCESS_KEY_ID"
echo "garage bootstrap complete"
