#!/bin/sh
set -eu
# One-command recovery for the staging stack. Run from the deploy directory
# (/opt/iserve/staging). Normal cycles only need `docker compose up -d`.
# Use this after `down -v`, a volume prune, or a fresh VPS: the Garage layout,
# key and bucket live in the garage_meta volume, not in the compose file.
#
# The garage service runs `server --single-node --default-bucket`, so a plain
# `up -d --wait` recreates layout, key and bucket and blocks until Garage is
# healthy. The verification below only reports; it creates nothing.
cd "$(dirname "$0")"
echo "Starting stack..."
COMPOSE_PROFILES="${COMPOSE_PROFILES:-full}" docker compose up -d --wait
echo "Verifying Garage storage..."
sh ./garage-bootstrap.sh
echo "Stack is up. Verify with: docker compose ps"
