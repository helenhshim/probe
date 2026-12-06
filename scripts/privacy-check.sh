#!/usr/bin/env bash
# Privacy check for this repo. Fails closed.
#   scripts/privacy-check.sh --staged      staged changes (pre-commit hook)
#   scripts/privacy-check.sh --all         every tracked file + full git history
#   scripts/privacy-check.sh --msg FILE    a commit message (commit-msg hook)
# Needs gitleaks on PATH and a private denylist at private/denylist.txt
# (one term per line, matched case-insensitively as whole words; never tracked).
# Cloning this repo? Create an empty private/denylist.txt to use the hooks.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
DENY="private/denylist.txt"
mode="${1:-}"

fail() { echo "privacy-check: $*" >&2; exit 1; }
[ -f "$DENY" ] || fail "missing $DENY (create it, even empty)"
if git ls-files --error-unmatch "$DENY" >/dev/null 2>&1; then fail "$DENY is tracked; remove it from git"; fi
command -v gitleaks >/dev/null || fail "gitleaks not installed"

# Strip blank lines and comments from the denylist
TERMS="$(mktemp)"; trap 'rm -f "$TERMS"' EXIT
grep -v -E '^\s*(#|$)' "$DENY" > "$TERMS" || true

deny_grep() { # args: extra git grep flags
  [ -s "$TERMS" ] || return 0
  if git grep -n -I -i -w -F -f "$TERMS" "$@"; then return 1; fi
  return 0
}

hits=0
case "$mode" in
  --staged)
    gitleaks git --staged --redact --no-banner . || hits=1
    deny_grep --cached || { echo "^ denylist hit in staged files" >&2; hits=1; }
    if [ -s "$TERMS" ] && git diff --cached --name-only | grep -i -w -F -f "$TERMS"; then echo "^ denylist hit in a file name" >&2; hits=1; fi
    ;;
  --all)
    gitleaks git --redact --no-banner . || hits=1
    deny_grep || { echo "^ denylist hit in tracked files" >&2; hits=1; }
    if [ -s "$TERMS" ] && git ls-files | grep -i -w -F -f "$TERMS"; then echo "^ denylist hit in a file name" >&2; hits=1; fi
    if [ -s "$TERMS" ] && git log --format=%B | grep -i -w -F -f "$TERMS"; then echo "^ denylist hit in a commit message" >&2; hits=1; fi
    if git log --format='%ae%n%ce' | sort -u | grep -v -E '@users\.noreply\.github\.com$'; then echo "^ commit email is not a GitHub noreply address" >&2; hits=1; fi
    ;;
  --msg)
    [ -n "${2:-}" ] || fail "--msg needs a file"
    if [ -s "$TERMS" ] && grep -v '^#' "$2" | grep -n -i -w -F -f "$TERMS"; then echo "^ denylist hit in commit message" >&2; hits=1; fi
    ;;
  *) fail "usage: $0 --staged | --all | --msg FILE" ;;
esac

[ "$hits" -eq 0 ] || fail "blocked: fix the hits above"
echo "privacy-check ($mode): 0 hits"
