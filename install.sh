#!/usr/bin/env bash
#
# Bundle and install every omp extension, the OpenCode v2 codex-effort TUI plugin,
# and optionally sync the canonical Codex-style keymap across omp, OpenCode, and Claude Code.
#
# Each omp extension is bundled with `bun build` into a single zero-dependency
# `~/.omp/agent/extensions/<name>/index.ts` (keeping `@oh-my-pi/*` external).
# Sidecar data files (*.md) install as symlinks to their repo copies.
#
# Usage:
#   ./install.sh                  # install extensions + OpenCode plugin
#   ./install.sh --sync-keymap    # also sync omp, OpenCode, and Claude keymaps
#   OMP_EXT_DIR=/other/dir ./install.sh

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST_ROOT="${OMP_EXT_DIR:-$HOME/.omp/agent/extensions}"
OPENCODE_CONFIG_DIR="${OPENCODE_CONFIG_DIR:-$HOME/.config/opencode}"
SYNC_KEYMAP=0

for arg in "$@"; do
   case "$arg" in
      --sync-keymap) SYNC_KEYMAP=1 ;;
      *)
         echo "Unknown argument: $arg" >&2
         exit 2
         ;;
   esac
done

if ! command -v bun >/dev/null 2>&1; then
   echo "Error: bun is required to bundle extensions." >&2
   exit 1
fi

for src in "$ROOT"/extensions/*/; do
   name="$(basename "$src")"
   dest="$DEST_ROOT/$name"
   rm -rf "$dest"
   mkdir -p "$dest"

   bun build "$src/index.ts" \
      --target=bun \
      --format=esm \
      --external='@oh-my-pi/*' \
      --outfile="$dest/index.ts" >/dev/null

   for sidecar in "$src"/*.md; do
      [ -e "$sidecar" ] || continue
      ln -s "$sidecar" "$dest/$(basename "$sidecar")"
   done
   echo "Installed omp extension: $name -> $dest"
done

for src in "$ROOT"/opencode/*/; do
   [ -d "$src" ] || continue
   name="$(basename "$src")"
   dest="$OPENCODE_CONFIG_DIR/$name"
   mkdir -p "$dest"

   if [ -f "$src/tui.ts" ]; then
      bun build "$src/tui.ts" \
         --target=bun \
         --format=esm \
         --external='@opencode/*' \
         --external='@opentui/*' \
         --outfile="$dest/tui.js" >/dev/null
      echo "Installed OpenCode TUI plugin: $name -> $dest/tui.js"
   fi

   if [ -f "$src/index.ts" ]; then
      bun build "$src/index.ts" \
         --target=bun \
         --format=esm \
         --external='@opencode/*' \
         --outfile="$dest/index.js" >/dev/null
      echo "Installed OpenCode server plugin: $name -> $dest/index.js"
   fi
done

if [ "$SYNC_KEYMAP" -eq 1 ]; then
   bun run "$ROOT/keymap/sync.ts"
fi
