#!/usr/bin/env bash
# Prepares a fresh checkout or worktree for `bun run check`, `bun run test` and
# its first push.
set -Eeuo pipefail

cd "${0%/*}/../.."

STEP=""
trap 'printf "[setup] failed at: %s\n" "$STEP" >&2' ERR

run() {
  STEP="$*"
  printf '[setup] %s\n' "$STEP"
  "$@"
}

LOCAL_ENV=.env
PLACEHOLDERS=scripts/setup/placeholders.dotenv

# `mise trust` is the one step that needs a binary the other steps do not, so a
# machine without mise runs the rest instead of stopping here.
if command -v mise >/dev/null 2>&1; then
  run mise trust mise.toml
else
  printf '[setup] mise not on PATH: skipped trusting mise.toml.\n'
fi

run bun install --frozen-lockfile
# Bun 1.3.1 leaves the root package's `prepare` unrun during `bun install`, and
# where mise is absent the bun on PATH may be that old, so the git hooks are
# written here whichever bun ran the install.
run bun run prepare
run bun run generate-void

# The local env file is gitignored, so a fresh clone has none and a worktree
# gets one only where the main checkout already had one. `-L` sits beside `-e`
# because `-e` follows a symlink: a dangling one reads as absent, and the copy
# would then write through it to a path outside the tree.
if [ -f "$LOCAL_ENV" ]; then
  printf '[setup] %s already exists: skipped copying %s.\n' "$LOCAL_ENV" "$PLACEHOLDERS"
elif [ -e "$LOCAL_ENV" ] || [ -L "$LOCAL_ENV" ]; then
  # The steps above did their work, so the exit reports the one thing this run
  # could not prepare rather than sending the reader back through all of them.
  # An explicit exit leaves the ERR trap unfired, so no step is named as failing.
  printf '[setup] %s exists and is not a regular file: remove that path, then setup copies %s in its place.\n' "$LOCAL_ENV" "$PLACEHOLDERS" >&2
  exit 1
else
  run cp "$PLACEHOLDERS" "$LOCAL_ENV"
  printf '[setup] %s holds placeholder values: edit them before pointing the tree at a real service.\n' "$LOCAL_ENV"
fi

printf '[setup] done.\n'
