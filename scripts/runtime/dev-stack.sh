#!/bin/sh
# Run the local development stack (web, realtime, worker) in one terminal.
# Stops every service when one exits or on Ctrl+C, with a bounded grace period.

set -u

GRACE_SECONDS=${DEV_STACK_GRACE_SECONDS:-10}
WEB_PORT=${PORT:-3002}
REALTIME_PORT_VALUE=${REALTIME_PORT:-3003}

status_dir=$(mktemp -d "${TMPDIR:-/tmp}/iserve-dev-stack.XXXXXX") || {
  echo '[dev-stack] cannot create a temporary directory' >&2
  exit 1
}
entries=""

cleanup() {
  rm -rf "$status_dir"
}
trap 'cleanup' EXIT

kill_tree() {
  local signal=$1
  local root=$2
  local child
  for child in $(pgrep -P "$root" 2>/dev/null); do
    kill_tree "$signal" "$child"
  done
  kill "-$signal" "$root" 2>/dev/null || true
}

is_alive() {
  local pid=$1
  local state
  kill -0 "$pid" 2>/dev/null || return 1
  state=$(ps -o stat= -p "$pid" 2>/dev/null | tr -d ' ')
  case $state in
    Z*) return 1 ;;
  esac
  return 0
}

check_port() {
  local port=$1
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "[dev-stack] port $port is already in use; stop the other process first" >&2
    lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | head -3 >&2
    return 1
  fi
}

start_service() {
  local name=$1
  shift
  (
    "$@"
    echo "$?" > "$status_dir/$name"
  ) &
  entries="$entries $name:$!"
  echo "[dev-stack] started $name (pid $!)"
}

stopping=0
stop_all() {
  [ "$stopping" -eq 1 ] && return
  stopping=1
  echo '[dev-stack] stopping services...' >&2
  local entry
  for entry in $entries; do
    kill_tree TERM "${entry#*:}"
  done
}
trap 'stop_all' INT TERM HUP

check_port "$WEB_PORT" || exit 1
check_port "$REALTIME_PORT_VALUE" || exit 1

start_service web bun run dev
start_service realtime bun run start:realtime
start_service worker bun run start:worker

exited_name=""
while [ "$stopping" -eq 0 ]; do
  for entry in $entries; do
    name=${entry%%:*}
    if [ -f "$status_dir/$name" ]; then
      exited_name=$name
      break 2
    fi
  done
  sleep 1
done

if [ -n "$exited_name" ]; then
  echo "[dev-stack] $exited_name exited (code $(cat "$status_dir/$exited_name")); stopping the rest" >&2
fi
stop_all

deadline=$(( $(date +%s) + GRACE_SECONDS ))
while :; do
  remaining=0
  for entry in $entries; do
    if is_alive "${entry#*:}"; then
      remaining=$((remaining + 1))
    fi
  done
  [ "$remaining" -eq 0 ] && break
  [ "$(date +%s)" -ge "$deadline" ] && break
  sleep 1
done

if [ "$remaining" -ne 0 ]; then
  echo "[dev-stack] forcing shutdown after ${GRACE_SECONDS}s" >&2
  for entry in $entries; do
    kill_tree KILL "${entry#*:}"
  done
fi

wait 2>/dev/null || true

if [ -n "$exited_name" ]; then
  exit 1
fi
exit 0
