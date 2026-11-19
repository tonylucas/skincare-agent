#!/bin/sh
# Stop hook: before Claude hands back, the checks of the CI that need no network run on
# what the branch changes (lint and tests for the back, typecheck, lint and jest for the
# front). A failure exits 2: Claude gets the output and fixes before stopping. Nothing
# changed against origin/main, nothing runs. Takes about 10 s for the back, 15 s for the
# front.
cd "$(git rev-parse --show-toplevel)" || exit 0

# Second stop after a block: let it through, or Claude loops on a check it cannot fix.
jq -e '.stop_hook_active' >/dev/null 2>&1 && exit 0

base=$(git merge-base HEAD origin/main 2>/dev/null) || exit 0
changed_files=$( (git diff --name-only "$base"; git ls-files --others --exclude-standard) | sort -u)
[ -z "$changed_files" ] && exit 0

output=$(mktemp)
failed=""
if echo "$changed_files" | grep -qE '\.py$|^pyproject\.toml$|^uv\.lock$'; then
  { make lint && uv run ruff format --check . && make test; } >"$output" 2>&1 || failed="back"
fi
if [ -z "$failed" ] && echo "$changed_files" | grep -q '^front/'; then
  (cd front && npm run typecheck && npm run lint && npm test --silent) >"$output" 2>&1 || failed="front"
fi

if [ -n "$failed" ]; then
  echo "Checks $failed en échec, à corriger avant de rendre la main :" >&2
  tail -60 "$output" >&2
  rm -f "$output"
  exit 2
fi
rm -f "$output"
