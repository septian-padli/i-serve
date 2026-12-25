#!/usr/bin/env bash
set -euo pipefail

authorized="${STAGING_RESET_AUTHORIZED:-}"
recovery_mode="${STAGING_RESET_RECOVERY_MODE-backup}"
force="${FORCE:-0}"
storage_purge="${STORAGE_PURGE:-0}"
if [[ "$authorized" != "1" ]]; then
  printf 'Set STAGING_RESET_AUTHORIZED=1 to authorize the guarded staging reset\n' >&2
  exit 1
fi
if [[ "$recovery_mode" != "backup" && "$recovery_mode" != "disposable" ]]; then
  printf 'STAGING_RESET_RECOVERY_MODE must be backup or disposable\n' >&2
  exit 1
fi
for flag in "$force" "$storage_purge"; do
  if [[ ! "$flag" =~ ^[01]$ ]]; then
    printf 'FORCE and STORAGE_PURGE must be 0 or 1\n' >&2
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
  "STAGING_RESET_AUTHORIZED='1' STAGING_RESET_RECOVERY_MODE='$recovery_mode' FORCE='$force' STORAGE_PURGE='$storage_purge' bash -lc 'trap \"rm -f $remote_script\" EXIT; bash $remote_script'"
