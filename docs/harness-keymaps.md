# Cross-Harness Keymaps, Docs & Clash Reference

Canonical baseline: **Codex CLI (`0.175.0`)** keybindings and behaviors, synced across **omp (`19.4.10`)**, **OpenCode (`2.5.1`)**, and **Claude Code (`2.1.341`)** from [`keymap/codex.yml`](../keymap/codex.yml) via `bun run keymap:sync`.

## Primary Docs

- **Codex CLI:** [Config reference](https://developers.openai.com/codex/config-reference) · [Runtime keymap defaults (`codex-rs/tui/src/keymap.rs`)](https://github.com/openai/codex/blob/main/codex-rs/tui/src/keymap.rs) · [Leader chords (`leader_defaults.rs`)](https://github.com/openai/codex/blob/main/codex-rs/tui/src/keymap/chords/leader_defaults.rs)
- **omp (oh-my-pi):** `@oh-my-pi/pi-tui` `app-keybindings.ts` & `keybindings.ts` (`~/.omp/agent/keybindings.yml`, `~/.omp/agent/extension-shortcuts.yml`)
- **OpenCode v2:** [Keybinds](https://opencode.ai/docs/cli/keybinds) · [CLI config schema (`v2/cli.json`)](https://opencode.ai/v2/cli.json) · [Building TUI plugins](https://opencode.ai/docs/build/plugins/cli)
- **Claude Code:** [Customize keyboard shortcuts](https://code.claude.com/docs/en/keybindings) · [JSON Schema](https://www.schemastore.org/claude-code-keybindings.json)

## Canonical Codex-Aligned Shortcuts

| Action | Canonical chord | Codex (`0.175.0`) | omp (`19.4.10`) | OpenCode (`2.5.1`) | Claude Code (`2.1.341`) |
| --- | --- | --- | --- | --- | --- |
| Effort ↓ / ↑ | `Alt+,` / `Alt+.` | Built-in (`chat.*_reasoning_effort`) | `reasoning-shortcuts` ext | `codex-effort` TUI plugin | `ModelPicker` + `EffortSlider` only |
| Undo / Redo | `Alt+Z` / `Alt+Shift+Z` | Built-in (`composer.undo/redo`) | `tui.editor.undo/redo` | `input.undo/redo` | `Chat` `chat:undo` (no redo action) |
| External editor | `Ctrl+G` | Built-in (`global.open_external_editor`) | `app.editor.external` | `prompt.editor` (`ctrl+g`, `<leader>e`) | `Chat` `chat:externalEditor` |
| Thinking / transcript | `Ctrl+T` | Built-in (`global.open_transcript`) | `app.thinking.toggle` | `session.toggle.thinking` (`variant.cycle` -> `<leader>v`) | `Global` `app:toggleTranscript` |
| Expand tool output | `Ctrl+O` | `global.copy` (default diff noted) | `app.tools.expand` | `session.verbosity.cycle` (`open.menu` -> `<leader>o`) | `Global` `app:toggleTranscript` |
| Copy prompt / reply | `Alt+Shift+C` | `global.copy` (`ctrl+o`) | `app.clipboard.copyPrompt` | `messages.copy` (`alt+shift+c`, `<leader>y`) | `Scroll` `selection:copy` (`ctrl+shift+c`) |
| Search transcript | `F3` | Built-in (`global.find_transcript`) | `app.transcript.search` (`f3`, `alt+/`) | `session.find` (`f3`, `<leader>f`) | Not exposed |
| Clear / redraw | `Ctrl+L` | Built-in (`global.clear_terminal`) | `app.display.reset` (`app.live.toggle` -> `alt+shift+v`) | `app.clear` (mini) | `Chat` `chat:clearInput` |
| Queue follow-up | `Ctrl+Q` | `Tab` (`composer.queue`) | `app.message.followUp` (`ctrl+q`, `ctrl+enter`) | `prompt.queue` (`ctrl+q`, `<leader>return`) | `Chat` `chat:queueSubmit` |
| Dequeue / edit queued | `Alt+Up` (`Shift+Up` fallback) | Built-in (`chat.edit_queued_message`) | `app.message.dequeue` | `session.queued_prompts` (`<leader>q`) | Not exposed |
| Subagent next / prev / main | `Alt+Shift+Right` / `Left` / `Up` | `/subagents` | `agent-cycle` ext | `session.child.next/previous/parent` | `Footer` arrows |
| Agent hub / list | `Alt+A` | `leader a` (`global.open_agents`) | `app.agents.hub` | `agent.list` (`alt+a`, `<leader>a`) | `claude agents` |
| Model picker | `Alt+M` | `/model` | `app.model.select` | `model.list` (`alt+m`, `<leader>m`) | `Chat` `chat:modelPicker` |
| Toggle TODOs | `Alt+T` | — | `hud-toggles` (`toggleTodo`) | — | `Global` `app:toggleTodos` |
| Toggle subagents / sidebar | `Alt+S` | — | `hud-toggles` (`toggleSubagents`) | `session.sidebar.toggle` (`alt+s`, `<leader>b`) | — |
| Toggle all HUDs | `Alt+Shift+T` | — | `hud-toggles` (`toggleAll`) | — | — |
| Transcript scroll | `j/k`, `PgUp/Dn`, `Ctrl+U/D`, `Ctrl+B/F`, `Home/End` | Built-in (`pager.*`) | `app.transcript.*` | `session.line/page/half.page/first/last` + `diff.*` | `Scroll` (`ctrl+shift+up/down`, `ctrl+alt+u/d/b/f`, `ctrl+home/end`) |
| Interrupt / Rewind | `Esc` / `Esc Esc` | Built-in | `app.interrupt` + `doubleEscapeAction: rewind` | `session.interrupt` + `session.undo` (`<leader>u`) | `app:interrupt` / `Esc Esc` |

## Outer Layer Clashes & Resolutions

Run `bun run keymap:audit` at any time to re-verify live machine configs.

| Outer layer | Intercepted chords | Affected harness action | Resolution |
| --- | --- | --- | --- |
| **Herdr-app** (`~/.config/herdr-app/keys.json`) | `alt-h/j/k/l`, `alt-left/right`, `alt-up/down`, `alt-shift-h/j/k/l` | `hud-toggles` (`alt+h`), `agent-cycle` (`alt+arrows`), `omp` `app.display.reset` (`alt+l`), `app.message.dequeue` (`alt+up`) | Moved `toggleAll` -> `alt+shift+t`, `agent-cycle` -> `alt+shift+arrows`, `display.reset` -> `ctrl+l`; `app.message.dequeue` keeps `shift+up` fallback alongside `alt+up`. |
| **Herdr-app** | `ctrl-shift-o`, `ctrl-shift-p`, `f2`, `shift-f2` | `omp` `app.tools.toggleVisibility`, `app.model.cycleBackward`; Codex `open_warnings`; OpenCode `model.cycle_recent` | Avoided binding canonical actions on `ctrl+shift+*` or `f2`. |
| **Zellij** (`~/.config/zellij/config.kdl`) | `Alt Left/Right/Up/Down` (unlocked), `Alt h/j/k/l`, `Alt g`, `Ctrl a` | Intercepted `Alt+Arrows` redundantly with `Alt+h/j/k/l` | Removed `Alt Left/Right/Up/Down` from `zellij/config.kdl` (kept `Alt h/j/k/l` for pane focus). |
| **tmux** (`~/.config/tmux/tmux.conf`) | `Ctrl+a` (prefix), `Alt+g` (keylocker), `Alt+o` (nested toggle) | `omp` `app.local.open` (`alt+g`), `app.links.hint` (`alt+o`); Claude `chat:fastMode` (`alt+o`) | `M-,` / `M-.` explicitly forwarded as CSI-u; canonical map avoids `alt+g` and `alt+o`. |
