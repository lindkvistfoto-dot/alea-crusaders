#!/usr/bin/env bash
# GitHub's REST variables collection contains values. Emit only relevant names.
# Missing permission is different from an empty list. Never print the response.
set -euo pipefail
repo="repos/${GITHUB_REPOSITORY:?}"
names() {
  local label="$1" path="$2" kind="$3" result
  if result="$(gh api --paginate "$repo/$path?per_page=100" --jq ".[\"$kind\"][].name | select(test(\"^(CF_|CLOUDFLARE_|OLYMPIA_RELEASE_APP_)\") and test(\"^[A-Z0-9_]+$\"))" 2>/dev/null)"; then
    printf '%s: %s\n' "$label" "${result:-no matching names}"
  else
    printf '%s: metadata unavailable to this identity\n' "$label"
  fi
}
names 'Repository secrets' actions/secrets secrets
names 'Repository variables' actions/variables variables
if ! environments="$(gh api --paginate "$repo/environments?per_page=100" --jq '.environments[].name | @uri' 2>/dev/null)"; then
  echo 'Environment metadata unavailable to this identity'
  exit 0
fi
printf 'Configured environments: %s\n' "${environments:-none}"
while IFS= read -r environment; do
  [[ -n "$environment" ]] || continue
  names "$environment secrets" "environments/$environment/secrets" secrets
  names "$environment variables" "environments/$environment/variables" variables
done <<< "$environments"
