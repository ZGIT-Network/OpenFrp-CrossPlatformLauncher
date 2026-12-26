#!/usr/bin/env bash
# Tauri fetches linuxdeploy and its plugins after the release binary is built.
set -euo pipefail
log=$(mktemp)
trap 'rm -f "$log"' EXIT
command=build
for attempt in 1 2 3; do
  if npm run tauri -- "$command" --ci "$@" 2>&1 | tee "$log"; then
    exit 0
  else
    status=$?
  fi
  if (( attempt == 3 )) || ! grep -Eq 'failed to bundle project: .?https://(raw\.githubusercontent\.com|github\.com)/tauri-apps/[^ ]+: status code (408|429|500|502|503|504)([^0-9]|$)' "$log"; then
    exit "$status"
  fi
  delay=$((attempt * 10))
  echo "Temporary Linux packaging download failure. Retrying bundle in ${delay}s ($attempt/2)." >&2
  sleep "$delay"
  command=bundle
done
