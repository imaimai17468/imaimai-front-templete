#!/usr/bin/env bash
# SessionStart hook: environment validation.
#
# The enforcement stack assumes tools that not every machine has (jq, bun, node).
# Gates that silently skip a missing dependency create sessions whose guarantees
# differ by machine with no signal. This hook makes the degrade visible at
# session start.
#
set -uo pipefail

INPUT="$(cat 2>/dev/null || true)"

ROOT="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../../.." && pwd)}"
# CLAUDE_PROJECT_DIR is where the session started, and the input's `cwd` is the
# checkout the session works in; in a worktree session those differ, so the
# checks on the checkout itself read `cwd` first.
TREE="$ROOT"
if command -v jq >/dev/null 2>&1 && [ -n "$INPUT" ]; then
  CWD="$(printf '%s' "$INPUT" | jq -r '.cwd // empty' 2>/dev/null)"
  [ -n "$CWD" ] && [ -d "$CWD" ] && TREE="$CWD"
fi

STRICT=0
if [ "${1:-}" = "--strict" ]; then
  STRICT=1
fi

GATE=()
SETUP=()
CREATED=()

command -v jq >/dev/null 2>&1 || GATE+=("jq (the env-file Bash guard lets every command through, the Stop gate cannot block, and scoped guidance does not point at a rule again after compaction; the permissions.deny rules in .claude/settings.json still apply)")
command -v bun >/dev/null 2>&1 || GATE+=("bun (the env-file Bash guard lets every command through, scoped guidance points at no rule, and the Stop quality gate and the Vite+ pre-commit/pre-push hooks cannot run)")
# The installed hooks, not the binary: `core.hooksPath` is shared by every
# worktree and resolved against each one's root, so a worktree without its own
# `.vite-hooks/_/pre-commit` runs no hook while every binary above is present.
( cd "$TREE" 2>/dev/null && [ "$(git config --get core.hooksPath)" = ".vite-hooks/_" ] && [ -f .vite-hooks/_/pre-commit ] ) || GATE+=("Vite+ git hooks not installed — pre-commit/pre-push run nothing (fix: bun run setup)")
# A fresh worktree has no node_modules until someone installs; the Stop gate
# and the git hooks both fail without it.
[ -d "$TREE/node_modules" ] || GATE+=("node_modules absent — fresh checkout or worktree (fix: bun run setup)")
# The void CLI checks the same floor when it starts and exits naming it, and
# `bun run setup`, the `bun run db:*` scripts and `bun run deploy` start it.
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit((major === 24 && minor >= 22) || (major === 26 && minor >= 12) || major > 26 ? 0 : 1)' >/dev/null 2>&1 || GATE+=("node 24.22+ or 26.12+ (the void CLI that bun run setup, db:* and deploy start exits under an older node; fix: mise install, which reads mise.toml)")

# Gitignored, so a fresh checkout has none, and a worktree gets one only where
# the main checkout already had one. `-L` sits beside `-e` because `-e` follows
# a symlink: a dangling one reads as absent, and the copy would then write
# through it to a path outside the tree. The copy runs from inside the tree so
# `cp` names the two files the way the entries below name theirs.
LOCAL_ENV=.env
PLACEHOLDERS=scripts/setup/placeholders.dotenv
if [ -e "$TREE/$LOCAL_ENV" ] || [ -L "$TREE/$LOCAL_ENV" ]; then
  [ -f "$TREE/$LOCAL_ENV" ] || SETUP+=("$LOCAL_ENV exists and is not a regular file (fix: remove that path, and the next session copies $PLACEHOLDERS in its place)")
elif CP_ERROR="$( ( cd "$TREE" && cp "$PLACEHOLDERS" "$LOCAL_ENV" ) 2>&1 )"; then
  CREATED+=("Created $LOCAL_ENV from $PLACEHOLDERS, whose values are placeholders (edit them before pointing the tree at a real service).")
else
  SETUP+=("$LOCAL_ENV absent, and copying $PLACEHOLDERS to it failed (fix: restore $PLACEHOLDERS, or make the checkout writable). cp said: ${CP_ERROR:-cp exited non-zero and printed nothing}")
fi
# The void plugin refuses to start while any other dotenv file sits at the
# root, so each one found is named here. Only names are listed, never a value.
for OTHER_ENV in "$TREE"/.env.* "$TREE"/.dev.vars*; do
  [ -e "$OTHER_ENV" ] || continue
  SETUP+=("${OTHER_ENV##*/} at the root stops bun run dev (fix: move its values into $LOCAL_ENV, then remove it)")
done
# A fork that skipped `bun run rename-project` keeps the template's name, and
# portless builds the dev host from it, so its `bun run dev` claims the host the
# template's own dev server holds and stops on "already registered". The
# template is told apart by the repository name in its origin URL, which a
# rename leaves alone; a copy with no origin counts as a fork.
PROJECT_NAME="$(sed -n 's/^  "name": "\(.*\)",$/\1/p' "$TREE/package.json" 2>/dev/null | head -n 1)"
ORIGIN="$(git -C "$TREE" remote get-url origin 2>/dev/null || true)"
ORIGIN_REPO="${ORIGIN%.git}"
ORIGIN_REPO="${ORIGIN_REPO##*/}"
if [ "$PROJECT_NAME" = "my-app" ] && [ "$ORIGIN_REPO" != "imaimai-front-templete" ]; then
  SETUP+=("package.json still names the project my-app, the template's name, so bun run dev serves under the same portless host as the template and stops if that one is running. Do not work around it with PORTLESS=0 (fix: bun run rename-project <name>, as docs/FORKING.md says)")
fi
[ -f "$TREE/.void/tsconfig.json" ] || SETUP+=(".void/tsconfig.json absent, so the type check cannot resolve void/env, void/db or @auth-schema (fix: bun run setup, or bun run generate-void)")

if [ "${#CREATED[@]}" -gt 0 ]; then
  printf '[env-check] %s\n' "${CREATED[@]}"
fi

ISSUES=$(( ${#GATE[@]} + ${#SETUP[@]} ))
if [ "$ISSUES" -gt 0 ]; then
  if [ "${#GATE[@]}" -gt 0 ]; then
    echo "[env-check] This session runs DEGRADED — missing gate dependencies:"
    printf '  - %s\n' "${GATE[@]}"
    echo "[env-check] Per AGENTS.md 'Degraded Environments': state the degrade to the user once, and do not treat skipped checks as passed."
  fi
  if [ "${#SETUP[@]}" -gt 0 ]; then
    echo "[env-check] Checkout setup incomplete:"
    printf '  - %s\n' "${SETUP[@]}"
  fi
else
  echo "[env-check] Gate dependencies and checkout setup look complete."
fi

# SessionStart is the only hook event that receives `model`, and it is optional;
# mid-session switches fire no hook at all, so this reports the session start.
MODEL=""
if command -v jq >/dev/null 2>&1 && [ -n "$INPUT" ]; then
  MODEL="$(printf '%s' "$INPUT" | jq -r '.model // empty' 2>/dev/null)"
fi
if [ -n "$MODEL" ]; then
  echo "[env-check] Session model: $MODEL"
else
  echo "[env-check] Session model not reported by the harness."
fi

if [ "$STRICT" = 1 ] && [ "$ISSUES" -gt 0 ]; then
  exit 1
fi
exit 0
