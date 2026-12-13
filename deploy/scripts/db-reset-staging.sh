#!/usr/bin/env bash
set -euo pipefail

force="${FORCE:-0}"
backup="${BACKUP:-0}"
for flag in "$force" "$backup"; do
  if [[ ! "$flag" =~ ^[01]$ ]]; then
    printf 'FORCE and BACKUP must be 0 or 1\n' >&2
    exit 1
  fi
done

remote_script="/tmp/iserve-db-reset-staging-$$.sh"
scp -q deploy/scripts/db-reset-staging-remote.sh "iserve:$remote_script"

ssh_args=(-T)
if [[ -t 0 ]]; then
  ssh_args=(-tt)
fi
ssh "${ssh_args[@]}" iserve \
  "FORCE='$force' BACKUP='$backup' bash -lc 'trap \"rm -f $remote_script\" EXIT; bash $remote_script'"
