#!/usr/bin/env bash
set -euo pipefail

remote_script="/tmp/iserve-db-reset-staging-$$.sh"
scp -q deploy/scripts/db-reset-staging-remote.sh "iserve:$remote_script"
ssh -tt iserve "bash -lc 'trap \"rm -f $remote_script\" EXIT; bash $remote_script'"
