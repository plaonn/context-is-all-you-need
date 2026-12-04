#!/usr/bin/env bash
# Blocks personal data and secrets from entering this public repository.
# Checks only lines added in the staged diff. Extra patterns (one extended
# regex per line) may live outside the repository in
# ${XDG_CONFIG_HOME:-$HOME/.config}/ciayn/forbidden-patterns.
set -euo pipefail

added=$(git diff --cached --no-color -U0 --diff-filter=AM -- . ':(exclude)scripts/check-public.sh' \
  | grep -E '^\+' | grep -vE '^\+\+\+ ' | sed 's/^+//' || true)
[ -z "$added" ] && exit 0

patterns=(
  '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  '(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}'
  'github_pat_[A-Za-z0-9_]{30,}'
  'sk-[A-Za-z0-9_-]{20,}'
  'xox[abposr]-[A-Za-z0-9-]{10,}'
  'AKIA[0-9A-Z]{16}'
  '/(Users|home)/[A-Za-z0-9._-]+/'
)
extra="${XDG_CONFIG_HOME:-$HOME/.config}/ciayn/forbidden-patterns"
if [ -f "$extra" ]; then
  while IFS= read -r line; do
    [ -n "$line" ] && [ "${line#\#}" = "$line" ] && patterns+=("$line")
  done < "$extra"
fi

fail=0
for p in "${patterns[@]}"; do
  if hits=$(printf '%s\n' "$added" | grep -nE -e "$p"); then
    echo "check-public: blocked pattern: $p" >&2
    printf '%s\n' "$hits" | head -5 >&2
    fail=1
  fi
done

emails=$(printf '%s\n' "$added" | grep -oE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' \
  | grep -vE '(@users\.noreply\.github\.com|^noreply@anthropic\.com|@example\.(com|org))$' || true)
if [ -n "$emails" ]; then
  echo "check-public: email address in staged changes:" >&2
  printf '%s\n' "$emails" | sort -u >&2
  fail=1
fi

[ "$fail" -eq 0 ] || { echo "check-public: remove the data above, or move it to a private place." >&2; exit 1; }
