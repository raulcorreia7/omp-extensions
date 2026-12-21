# omp-extensions

Codex-aligned extensions, TUI plugins, and cross-harness keymap tooling for [omp (oh-my-pi)](https://github.com/can1357/oh-my-pi), OpenCode v2, and Claude Code.

## Extensions & Plugins

| Component | Target | What it does | Default keys |
| --- | --- | --- | --- |
| `extensions/reasoning-shortcuts` | omp | Clamped directional reasoning effort stepping | `Alt+,` lower, `Alt+.` higher |
| `extensions/agent-cycle` | omp | Focus cycling between subagents (clash-free with Herdr/Zellij) | `Alt+Shift+Right` next, `Alt+Shift+Left` prev, `Alt+Shift+Up` main |
| `extensions/hud-toggles` | omp | Toggle TODO and Subagents panels (hidden at start) | `Alt+T` TODO, `Alt+S` Subagents, `Alt+Shift+T` both; `/hud` |
| `extensions/expand-refresh` | omp | Rewrites retired transcript rows on expand/collapse + click-to-expand tool cards | click a tool card (`tui.mouse` on) |
| `extensions/local-inference` | omp | Registers a [llama-swap](https://github.com/mostlygeek/llama-swap) server as `local-inference` | see [its README](extensions/local-inference/README.md) |
| `opencode/codex-effort` | OpenCode v2 | Clamped directional reasoning variant stepping sharing `shared/efforts.ts` | `Alt+,` lower, `Alt+.` higher |
| `opencode/local-inference` | OpenCode v2 | Registers a [llama-swap](https://github.com/mostlygeek/llama-swap) server as `local-inference`, catalog read from the server | see [its README](opencode/local-inference/README.md) |
| `keymap/sync.ts` | omp, OpenCode, Claude | Syncs [`keymap/codex.yml`](keymap/codex.yml) and audits mux/terminal clashes | `bun run keymap:audit`, `bun run keymap:sync` |

Shared runtime helpers live in `shared/` (`chords.ts`, `efforts.ts`, `omp-host.ts`, `yaml.ts`) and are inlined into each installed artifact at install time via `bun build`.

## Install

Requires Bun (`>= 1.2`). Clone and install:

```sh
git clone https://github.com/raulcorreia7/omp-extensions.git
cd omp-extensions
./install.sh --sync-keymap
```

- `./install.sh` bundles each `extensions/<name>/index.ts` into `~/.omp/agent/extensions/<name>/index.ts` (keeping `@oh-my-pi/*` external), symlinks sidecar `*.md` files, bundles `opencode/codex-effort/tui.ts` into `~/.config/opencode/codex-effort/tui.js`, and bundles `opencode/local-inference/index.ts` into `~/.config/opencode/local-inference/index.js`.
- `--sync-keymap` also runs `keymap/sync.ts`, writing `~/.omp/agent/keybindings.yml`, `~/.omp/agent/extension-shortcuts.yml`, `~/.config/opencode/cli.json` (merging `keybinds`/`plugins`), and `~/.claude/keybindings.json`.
- Set `OMP_EXT_DIR` or `OPENCODE_CONFIG_DIR` to override install roots. Restart running sessions to pick up new extensions.

## Configure

- **Canonical keymap:** edit [`keymap/codex.yml`](keymap/codex.yml) or add machine-local overrides in `~/.config/agent-keymap.local.yml`, then run `bun run keymap:audit && bun run keymap:sync`.
- **Extension-only overrides:** `~/.omp/agent/extension-shortcuts.yml` (or `OMP_EXTENSION_SHORTCUTS`) rebinds `reasoning-shortcuts`, `agent-cycle`, `hud-toggles`, and `codex-effort` without rebuilding.
- **Cross-harness reference & clash audit:** see [`docs/harness-keymaps.md`](docs/harness-keymaps.md).
- **local-inference:** `~/.omp/agent/local-inference.yml` lists server candidates; see [its README](extensions/local-inference/README.md).

## Develop

```sh
bun install
bun run typecheck      # strict TypeScript over shared/, extensions/, opencode/, keymap/, tests/
bun run test           # unit tests for chords, efforts, keymap sync, and clash detection
bun run keymap:audit   # audit clashes against Herdr, Zellij, and tmux
bun run format         # Biome, 3-space indent
```

See `AGENTS.md` for repo conventions and `CHANGELOG.md` for history.

## License

[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)
