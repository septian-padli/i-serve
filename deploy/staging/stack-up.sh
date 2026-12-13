#!/bin/sh
set -eu
# One-command recovery for the staging stack. Run from the deploy directory
# (/opt/iserve/staging). Normal cycles only need `docker compose up -d`;
# use this after `down -v`, a volume prune, or a fresh VPS: the Garage layout,
# key and bucket live in the garage_meta volume, not in the compose file.
cd "$(dirname "$0")"
echo "Starting stack..."
COMPOSE_PROFILES="${COMPOSE_PROFILES:-full}" docker compose up -d --wait
echo "Bootstrapping Garage (idempotent)..."
sh ./garage-bootstrap.sh
echo "Stack is up. Verify with: docker compose ps"
