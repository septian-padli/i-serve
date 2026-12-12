#!/bin/sh
set -eu

# Load the same local values Compose uses. Run from the repository root.
set -a
. ./.env
set +a

GARAGE="docker compose exec -T garage-dev /garage -c /etc/garage.toml"

attempt=0
until $GARAGE status >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -gt 60 ]; then
    echo "garage did not become ready" >&2
    exit 1
  fi
  sleep 1
done

NODE_ID=$($GARAGE node id -q | cut -d@ -f1)
if ! $GARAGE layout show | grep -q "$NODE_ID"; then
  $GARAGE layout assign -z dc1 -c 1G "$NODE_ID"
  $GARAGE layout apply --version 1
fi

if ! $GARAGE key list | grep -q "$S3_ACCESS_KEY_ID"; then
  $GARAGE key import --yes "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" -n iserve-dev
fi

if ! $GARAGE bucket list | grep -q "$S3_BUCKET"; then
  $GARAGE bucket create "$S3_BUCKET"
fi

$GARAGE bucket allow --read --write --owner "$S3_BUCKET" --key "$S3_ACCESS_KEY_ID"
echo "garage bootstrap complete"
