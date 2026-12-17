# AGENTS.md

Conventions for this repository. They come from explicit requests only.

## Layout

- `shared/` holds reusable runtime modules (`chords.ts`, `efforts.ts`, `omp-host.ts`, `yaml.ts`).
- One omp extension per directory under `extensions/<name>/index.ts` + `package.json`, exporting the
  factory as `default`. Sidecar data files (`*.md`) sit beside `index.ts`.
- OpenCode v2 plugins live under `opencode/<name>/` with `package.json`: a TUI part in `tui.ts`, a
  server part in `index.ts`.
- `keymap/codex.yml` and `keymap/sync.ts` hold the canonical Codex-aligned keymap, target renderers,
  and outer-layer clash auditor (Herdr, Zellij, tmux).
- `tests/` holds `bun test` unit tests.

## File headers

- Every extension and plugin entry point starts with a comment block holding its purpose, `@author`,
  `@version`, and install destination. Update the block when it changes.
- `package.json` holds `name`, `version`, `description`, and `author`.

## Tooling

- Format with `bun run format` (`biome.json`: 3-space indent, double quotes).
- Type-check with `bun run typecheck` (`tsconfig.json`: maximal strictness).
- Test with `bun run test` and audit clashes with `bun run keymap:audit`.

## Install

- `./install.sh` bundles each `extensions/<name>/index.ts` with `bun build` into a standalone
  `~/.omp/agent/extensions/<name>/index.ts` (keeping `@oh-my-pi/*` external) and replaces that
  directory on every run. Sidecar `*.md` files install as symlinks to their repo copies.
- `./install.sh` also bundles `opencode/<name>/tui.ts` into `~/.config/opencode/<name>/tui.js`.
- Pass `--sync-keymap` (or run `bun run keymap:sync`) to update omp, OpenCode, and Claude keymaps.
## Changelog

- Record every notable change in `CHANGELOG.md` under Added, Changed, or Fixed.

## Commits

- Start the subject with `omp-extensions: `.
- One concern per commit, and state what changed and why. Focus on what
  changed, not on how it is implemented.
