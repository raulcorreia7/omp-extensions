#!/usr/bin/env bun
/**
 * Canonical Codex keymap renderer, syncer, and cross-layer clash auditor.
 *
 * Reads `keymap/codex.yml` (plus optional `~/.config/agent-keymap.local.yml`),
 * audits clashes against Herdr, Zellij, and tmux, and writes consistent
 * keybinding configs for omp, OpenCode v2, and Claude Code.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { normalizeChord } from "../shared/chords.ts";
import { isRecord, readYamlRecord } from "../shared/yaml.ts";

export interface KeymapSpec {
   effort: { decrease: string; increase: string };
   editor: { undo: string; redo: string; external: string };
   transcript: {
      toggleThinking: string;
      expandTools: string;
      search: string;
      copy: string;
      clear: string;
   };
   scroll: {
      lineUp: string[];
      lineDown: string[];
      pageUp: string[];
      pageDown: string[];
      halfPageUp: string[];
      halfPageDown: string[];
      top: string[];
      bottom: string[];
   };
   queue: { enqueue: string; dequeue: string };
   agents: { hub: string; next: string; previous: string; home: string };
   models: { select: string; selectTemporary: string };
   hud: { toggleTodo: string; toggleSubagents: string; toggleAll: string };
}

export interface MuxBinding {
   layer: "herdr" | "zellij" | "tmux";
   chord: string;
   rawChord: string;
   action: string;
}

export interface ClashFinding {
   severity: "error" | "warn";
   harness: string;
   action: string;
   chord: string;
   conflictsWith: string;
   fallback?: string;
}

export type SyncTarget = "omp" | "opencode" | "claude";

const ALL_TARGETS: readonly SyncTarget[] = ["omp", "opencode", "claude"];

function requireString(obj: Record<string, unknown>, key: string, section: string): string {
   const value = obj[key];
   if (typeof value !== "string" || value.trim() === "") {
      throw new Error(`Invalid keymap: expected non-empty string at ${section}.${key}`);
   }
   return value.trim();
}

function requireStringList(obj: Record<string, unknown>, key: string, section: string): string[] {
   const value = obj[key];
   if (typeof value === "string" && value.trim() !== "") return [value.trim()];
   if (
      Array.isArray(value) &&
      value.length > 0 &&
      value.every((entry) => typeof entry === "string" && entry.trim() !== "")
   ) {
      return value.map((entry) => (entry as string).trim());
   }
   throw new Error(`Invalid keymap: expected non-empty string list at ${section}.${key}`);
}

function requireSection(root: Record<string, unknown>, key: string): Record<string, unknown> {
   const section = root[key];
   if (!isRecord(section)) {
      throw new Error(`Invalid keymap: missing section "${key}"`);
   }
   return section;
}

function mergeRecords(
   base: Record<string, unknown>,
   override: Record<string, unknown>,
): Record<string, unknown> {
   const merged: Record<string, unknown> = { ...base };
   for (const [key, value] of Object.entries(override)) {
      const existing = merged[key];
      if (isRecord(existing) && isRecord(value)) {
         merged[key] = mergeRecords(existing, value);
      } else {
         merged[key] = value;
      }
   }
   return merged;
}

/** Parse and validate canonical keymap YAML, with optional machine-local override YAML. */
export function loadCanonicalKeymap(basePath: string, localOverridePath?: string): KeymapSpec {
   const base = readYamlRecord(basePath);
   if (!base) throw new Error(`Keymap file not found: ${basePath}`);

   const local = localOverridePath ? readYamlRecord(localOverridePath) : undefined;
   const root = local ? mergeRecords(base, local) : base;

   const effort = requireSection(root, "effort");
   const editor = requireSection(root, "editor");
   const transcript = requireSection(root, "transcript");
   const scroll = requireSection(root, "scroll");
   const queue = requireSection(root, "queue");
   const agents = requireSection(root, "agents");
   const models = requireSection(root, "models");
   const hud = requireSection(root, "hud");

   return {
      effort: {
         decrease: requireString(effort, "decrease", "effort"),
         increase: requireString(effort, "increase", "effort"),
      },
      editor: {
         undo: requireString(editor, "undo", "editor"),
         redo: requireString(editor, "redo", "editor"),
         external: requireString(editor, "external", "editor"),
      },
      transcript: {
         toggleThinking: requireString(transcript, "toggleThinking", "transcript"),
         expandTools: requireString(transcript, "expandTools", "transcript"),
         search: requireString(transcript, "search", "transcript"),
         copy: requireString(transcript, "copy", "transcript"),
         clear: requireString(transcript, "clear", "transcript"),
      },
      scroll: {
         lineUp: requireStringList(scroll, "lineUp", "scroll"),
         lineDown: requireStringList(scroll, "lineDown", "scroll"),
         pageUp: requireStringList(scroll, "pageUp", "scroll"),
         pageDown: requireStringList(scroll, "pageDown", "scroll"),
         halfPageUp: requireStringList(scroll, "halfPageUp", "scroll"),
         halfPageDown: requireStringList(scroll, "halfPageDown", "scroll"),
         top: requireStringList(scroll, "top", "scroll"),
         bottom: requireStringList(scroll, "bottom", "scroll"),
      },
      queue: {
         enqueue: requireString(queue, "enqueue", "queue"),
         dequeue: requireString(queue, "dequeue", "queue"),
      },
      agents: {
         hub: requireString(agents, "hub", "agents"),
         next: requireString(agents, "next", "agents"),
         previous: requireString(agents, "previous", "agents"),
         home: requireString(agents, "home", "agents"),
      },
      models: {
         select: requireString(models, "select", "models"),
         selectTemporary: requireString(models, "selectTemporary", "models"),
      },
      hud: {
         toggleTodo: requireString(hud, "toggleTodo", "hud"),
         toggleSubagents: requireString(hud, "toggleSubagents", "hud"),
         toggleAll: requireString(hud, "toggleAll", "hud"),
      },
   };
}
function dedupe(keys: readonly string[]): string[] {
   const seen = new Set<string>();
   const out: string[] = [];
   for (const key of keys) {
      const norm = normalizeChord(key);
      if (norm === "" || seen.has(norm)) continue;
      seen.add(norm);
      out.push(key);
   }
   return out;
}

/** Build the structured omp keybindings map (used by both renderer and clash auditor). */
export function buildOmpKeybindings(spec: KeymapSpec): Record<string, string[]> {
   return {
      "tui.editor.undo": dedupe([spec.editor.undo, "ctrl+-", "ctrl+_"]),
      "tui.editor.redo": dedupe([spec.editor.redo, "ctrl+^", "ctrl+shift+6"]),
      "app.editor.external": dedupe([spec.editor.external]),
      "app.thinking.toggle": dedupe([spec.transcript.toggleThinking]),
      "app.tools.expand": dedupe([spec.transcript.expandTools]),
      // Move display.reset from alt+l (grabbed by Herdr) to Codex's ctrl+l, and move live voice off ctrl+l.
      "app.display.reset": dedupe([spec.transcript.clear, "alt+shift+r"]),
      "app.live.toggle": ["alt+shift+v"],
      "app.clipboard.copyPrompt": dedupe([spec.transcript.copy]),
      "app.message.followUp": dedupe([spec.queue.enqueue, "ctrl+enter"]),
      "app.message.dequeue": dedupe([spec.queue.dequeue, "shift+up"]),
      "app.agents.hub": dedupe([spec.agents.hub]),
      "app.model.select": dedupe([spec.models.select]),
      "app.model.selectTemporary": dedupe([spec.models.selectTemporary]),
      "app.transcript.search": dedupe([spec.transcript.search, "alt+/"]),
      "app.transcript.lineUp": dedupe(spec.scroll.lineUp),
      "app.transcript.lineDown": dedupe(spec.scroll.lineDown),
      "app.transcript.pageUp": dedupe(spec.scroll.pageUp),
      "app.transcript.pageDown": dedupe(spec.scroll.pageDown),
      "app.transcript.halfPageUp": dedupe(spec.scroll.halfPageUp),
      "app.transcript.halfPageDown": dedupe(spec.scroll.halfPageDown),
      "app.transcript.top": dedupe(spec.scroll.top),
      "app.transcript.bottom": dedupe(spec.scroll.bottom),
   };
}

export function renderOmpKeybindings(spec: KeymapSpec): string {
   const map = buildOmpKeybindings(spec);
   const lines = [
      "# Generated by omp-extensions/keymap/sync.ts from keymap/codex.yml.",
      "# Codex-style bindings with omp defaults preserved as secondary keys.",
   ];
   for (const [action, keys] of Object.entries(map)) {
      const list = `[${keys.map((item) => JSON.stringify(item)).join(", ")}]`;
      lines.push(`${action}: ${list}`);
   }
   return `${lines.join("\n")}\n`;
}

export function renderExtensionShortcuts(spec: KeymapSpec): string {
   const lines = [
      "# Generated by omp-extensions/keymap/sync.ts from keymap/codex.yml.",
      "# Shared shortcut overrides read by omp extensions and OpenCode codex-effort.",
      "reasoning-shortcuts:",
      `   decrease: ${JSON.stringify(spec.effort.decrease)}`,
      `   increase: ${JSON.stringify(spec.effort.increase)}`,
      "agent-cycle:",
      `   forward: ${JSON.stringify(spec.agents.next)}`,
      `   backward: ${JSON.stringify(spec.agents.previous)}`,
      `   home: ${JSON.stringify(spec.agents.home)}`,
      "hud-toggles:",
      `   toggleTodo: ${JSON.stringify(spec.hud.toggleTodo)}`,
      `   toggleSubagents: ${JSON.stringify(spec.hud.toggleSubagents)}`,
      `   toggleAll: ${JSON.stringify(spec.hud.toggleAll)}`,
   ];
   return `${lines.join("\n")}\n`;
}

/** Lowercase OpenCode keybind token (pageUp -> pageup, etc.). */
function toOpenCodeKey(chord: string): string {
   return chord
      .trim()
      .split(/\s+/)
      .map((stroke) =>
         stroke
            .split("+")
            .map((part) => {
               const low = part.toLowerCase();
               if (low === "enter") return "return";
               return low;
            })
            .join("+"),
      )
      .join(" ");
}

function joinOpenCode(keys: readonly string[]): string {
   return dedupe(keys.map(toOpenCodeKey)).join(",");
}

export function buildOpenCodeKeybinds(spec: KeymapSpec): Record<string, string> {
   return {
      // Effort is handled directionally by ./codex-effort (Alt+, / Alt+.), freeing ctrl+t for thinking.
      "variant.cycle": "<leader>v",
      "session.toggle.thinking": toOpenCodeKey(spec.transcript.toggleThinking),
      "session.verbosity.cycle": toOpenCodeKey(spec.transcript.expandTools),
      "open.menu": "<leader>o",
      "prompt.editor": joinOpenCode([spec.editor.external, "<leader>e"]),
      "input.undo": joinOpenCode([spec.editor.undo, "ctrl+-", "super+z"]),
      "input.redo": joinOpenCode([spec.editor.redo, "ctrl+.", "super+shift+z"]),
      "session.find": joinOpenCode([spec.transcript.search, "<leader>f", "super+f"]),
      "messages.copy": joinOpenCode([spec.transcript.copy, "<leader>y"]),
      "app.clear": toOpenCodeKey(spec.transcript.clear),
      "prompt.queue": joinOpenCode([spec.queue.enqueue, "<leader>return"]),
      "model.list": joinOpenCode([spec.models.select, "<leader>m"]),
      "agent.list": joinOpenCode([spec.agents.hub, "<leader>a"]),
      "session.sidebar.toggle": joinOpenCode([spec.hud.toggleSubagents, "<leader>b"]),
      // Keep arrow defaults for subagent bar while matching omp agent-cycle chords.
      "session.child.next": joinOpenCode([spec.agents.next, "right"]),
      "session.child.previous": joinOpenCode([spec.agents.previous, "left"]),
      "session.parent": joinOpenCode([spec.agents.home, "up"]),
      // Free ctrl+g from session.first so prompt.editor owns it without conflict.
      "session.first": "home,ctrl+home,alt+home",
      "session.last": "end,ctrl+end,ctrl+alt+g",
      "session.line.up": "ctrl+shift+up,ctrl+alt+y",
      "session.line.down": "ctrl+shift+down,ctrl+alt+e",
      "session.page.up": "pageup,ctrl+alt+b",
      "session.page.down": "pagedown,ctrl+alt+f",
      "session.half.page.up": "ctrl+alt+u",
      "session.half.page.down": "ctrl+alt+d",
   };
}

/** Merge canonical Codex keybinds + plugin entry into existing OpenCode v2 cli.json without clobbering user settings. */
export function mergeOpenCodeCliConfig(
   existing: Record<string, unknown>,
   spec: KeymapSpec,
   pluginEntry = "./codex-effort",
): Record<string, unknown> {
   const next: Record<string, unknown> = { ...existing };
   if (typeof next["$schema"] !== "string") {
      next["$schema"] = "https://opencode.ai/v2/cli.json";
   }

   const existingSession = isRecord(existing["session"]) ? existing["session"] : {};
   next["session"] = {
      sidebar: "hide",
      scrollbar: true,
      thinking: "hide",
      submit_scroll: "bottom",
      tps: true,
      ...existingSession,
   };

   const existingDiffs = isRecord(existing["diffs"]) ? existing["diffs"] : {};
   next["diffs"] = {
      wrap: "word",
      ...existingDiffs,
   };

   const existingKeybinds = isRecord(existing["keybinds"]) ? existing["keybinds"] : {};
   next["keybinds"] = {
      ...existingKeybinds,
      ...buildOpenCodeKeybinds(spec),
   };

   const rawPlugins = Array.isArray(existing["plugins"]) ? [...existing["plugins"]] : [];
   const hasPlugin = rawPlugins.some(
      (item) => item === pluginEntry || (isRecord(item) && item["package"] === pluginEntry),
   );
   if (!hasPlugin) rawPlugins.push(pluginEntry);
   next["plugins"] = rawPlugins;

   return next;
}

export interface ClaudeKeybindingsFile {
   $schema: string;
   $docs: string;
   bindings: Array<{
      context: string;
      bindings: Record<string, string | null>;
   }>;
}

/** Render Claude Code keybindings.json aligned to Codex shortcuts. */
export function renderClaudeKeybindings(spec: KeymapSpec): ClaudeKeybindingsFile {
   const toggleThinking = normalizeChord(spec.transcript.toggleThinking);
   const expandTools = normalizeChord(spec.transcript.expandTools);
   const globalBindings: Record<string, string | null> = {
      // Align ctrl+t to transcript (Codex/omp/OpenCode) and alt+t to TODOs (omp hud-toggles).
      [toggleThinking]: "app:toggleTranscript",
      [normalizeChord(spec.hud.toggleTodo)]: "app:toggleTodos",
   };
   if (expandTools !== toggleThinking) {
      globalBindings[expandTools] = "app:toggleTranscript";
   }

   return {
      $schema: "https://www.schemastore.org/claude-code-keybindings.json",
      $docs: "https://code.claude.com/docs/en/keybindings",
      bindings: [
         {
            context: "Global",
            bindings: globalBindings,
         },
         {
            context: "Chat",
            bindings: {
               [normalizeChord(spec.editor.undo)]: "chat:undo",
               [normalizeChord(spec.editor.external)]: "chat:externalEditor",
               [normalizeChord(spec.transcript.clear)]: "chat:clearInput",
               [normalizeChord(spec.queue.enqueue)]: "chat:queueSubmit",
               [normalizeChord(spec.models.select)]: "chat:modelPicker",
            },
         },
         {
            context: "Scroll",
            bindings: {
               "ctrl+shift+up": "scroll:lineUp",
               "ctrl+shift+down": "scroll:lineDown",
               "ctrl+alt+u": "scroll:halfPageUp",
               "ctrl+alt+d": "scroll:halfPageDown",
               "ctrl+alt+b": "scroll:fullPageUp",
               "ctrl+alt+f": "scroll:fullPageDown",
               "ctrl+home": "scroll:top",
               "ctrl+end": "scroll:bottom",
            },
         },
         {
            context: "ModelPicker",
            bindings: {
               [normalizeChord(spec.effort.decrease)]: "modelPicker:decreaseEffort",
               [normalizeChord(spec.effort.increase)]: "modelPicker:increaseEffort",
            },
         },
         {
            context: "EffortSlider",
            bindings: {
               [normalizeChord(spec.effort.decrease)]: "effortSlider:decreaseEffort",
               [normalizeChord(spec.effort.increase)]: "effortSlider:increaseEffort",
            },
         },
      ],
   };
}

// ── Outer mux / terminal parser for clash auditing ───────────────────────

export function parseHerdrKeys(jsonText: string): MuxBinding[] {
   const parsed: unknown = JSON.parse(jsonText);
   if (!isRecord(parsed) || !isRecord(parsed["global"])) return [];

   const bindings: MuxBinding[] = [];
   for (const [rawChord, action] of Object.entries(parsed["global"])) {
      if (typeof action !== "string") continue;
      const chord = normalizeChord(rawChord);
      if (chord) bindings.push({ layer: "herdr", chord, rawChord, action });
   }
   return bindings;
}

/** Extract unlocked `shared_except "locked"` bindings from Zellij KDL. */
export function parseZellijUnlockedKeys(kdlText: string): MuxBinding[] {
   const bindings: MuxBinding[] = [];
   const blockPattern = /shared_except\s+"locked"\s*\{([\s\S]*?)\n\s{4}\}/g;
   for (const blockMatch of kdlText.matchAll(blockPattern)) {
      const body = blockMatch[1] ?? "";
      for (const rawLine of body.split("\n")) {
         const line = rawLine.replace(/\/\/.*$/, "").trim();
         if (!line.startsWith("bind ")) continue;
         const actionMatch = /\{\s*([A-Za-z0-9_]+)/.exec(line);
         const action = actionMatch?.[1] ?? "action";
         const header = line.split("{")[0] ?? "";
         for (const keyMatch of header.matchAll(/"([^"]+)"/g)) {
            const rawChord = keyMatch[1] ?? "";
            // Zellij writes "Alt h", "Alt Left", "Ctrl a" with spaces instead of "+".
            const normalized = normalizeChord(rawChord.replace(/\s+/g, "+"));
            if (normalized) bindings.push({ layer: "zellij", chord: normalized, rawChord, action });
         }
      }
   }
   return bindings;
}

/** Extract root-table (`bind -n` / `bind-key -n`) bindings from tmux.conf, skipping passthrough sends. */
export function parseTmuxRootKeys(confText: string): MuxBinding[] {
   const bindings: MuxBinding[] = [];
   for (const rawLine of confText.split("\n")) {
      const line = rawLine.trim();
      if (line === "" || line.startsWith("#")) continue;
      const match = /^bind(?:-key)?\s+-n\s+(\S+)\s+(.+)$/.exec(line);
      if (!match) continue;
      const rawChord = match[1] ?? "";
      const action = (match[2] ?? "").trim();
      // Passthrough send-keys (e.g. CSI-u Alt+, / Alt+. or C-l) intentionally deliver to the pane.
      if (action.startsWith("send-keys")) continue;
      const normalized = normalizeChord(rawChord);
      if (normalized) bindings.push({ layer: "tmux", chord: normalized, rawChord, action });
   }
   return bindings;
}

export interface MuxPaths {
   herdrKeysPath?: string;
   zellijConfigPath?: string;
   tmuxConfigPath?: string;
}

export function collectMuxBindings(paths: MuxPaths): MuxBinding[] {
   const out: MuxBinding[] = [];
   if (paths.herdrKeysPath && existsSync(paths.herdrKeysPath)) {
      out.push(...parseHerdrKeys(readFileSync(paths.herdrKeysPath, "utf8")));
   }
   if (paths.zellijConfigPath && existsSync(paths.zellijConfigPath)) {
      out.push(...parseZellijUnlockedKeys(readFileSync(paths.zellijConfigPath, "utf8")));
   }
   if (paths.tmuxConfigPath && existsSync(paths.tmuxConfigPath)) {
      out.push(...parseTmuxRootKeys(readFileSync(paths.tmuxConfigPath, "utf8")));
   }
   return out;
}

interface ActionEntry {
   harness: string;
   context: string;
   action: string;
   chords: string[];
}

function collectHarnessActions(spec: KeymapSpec): ActionEntry[] {
   const entries: ActionEntry[] = [];

   const ompMain = buildOmpKeybindings(spec);
   for (const [action, chords] of Object.entries(ompMain)) {
      // Transcript pager keys (j/k/space/home/end/ctrl+u/ctrl+d) are active only in transcript pager.
      const context = action.startsWith("app.transcript.") ? "transcript" : "main";
      entries.push({ harness: "omp", context, action, chords });
   }
   entries.push(
      {
         harness: "omp",
         context: "main",
         action: "ext.reasoning.decrease",
         chords: [spec.effort.decrease],
      },
      {
         harness: "omp",
         context: "main",
         action: "ext.reasoning.increase",
         chords: [spec.effort.increase],
      },
      {
         harness: "omp",
         context: "main",
         action: "ext.agentCycle.next",
         chords: [spec.agents.next],
      },
      {
         harness: "omp",
         context: "main",
         action: "ext.agentCycle.previous",
         chords: [spec.agents.previous],
      },
      {
         harness: "omp",
         context: "main",
         action: "ext.agentCycle.home",
         chords: [spec.agents.home],
      },
      { harness: "omp", context: "main", action: "ext.hud.todo", chords: [spec.hud.toggleTodo] },
      {
         harness: "omp",
         context: "main",
         action: "ext.hud.subagents",
         chords: [spec.hud.toggleSubagents],
      },
      { harness: "omp", context: "main", action: "ext.hud.all", chords: [spec.hud.toggleAll] },
   );

   const ocBinds = buildOpenCodeKeybinds(spec);
   for (const [action, raw] of Object.entries(ocBinds)) {
      const chords = raw
         .split(",")
         .map((s) => s.trim())
         .filter(Boolean);
      const context =
         action.startsWith("session.child.") || action === "session.parent" ? "subagent" : "main";
      entries.push({ harness: "opencode", context, action, chords });
   }
   entries.push(
      {
         harness: "opencode",
         context: "main",
         action: "plugin.codexEffort.decrease",
         chords: [spec.effort.decrease],
      },
      {
         harness: "opencode",
         context: "main",
         action: "plugin.codexEffort.increase",
         chords: [spec.effort.increase],
      },
   );

   const claude = renderClaudeKeybindings(spec);
   for (const block of claude.bindings) {
      for (const [chord, action] of Object.entries(block.bindings)) {
         if (action === null) continue;
         entries.push({ harness: "claude", context: block.context, action, chords: [chord] });
      }
   }

   return entries;
}

/** Detect both intra-harness duplicate chords and outer mux/terminal interceptions. */
export function detectClashes(
   spec: KeymapSpec,
   muxBindings: readonly MuxBinding[],
): ClashFinding[] {
   const findings: ClashFinding[] = [];
   const actions = collectHarnessActions(spec);

   // 1. Intra-harness conflicts (same harness + context + normalized chord).
   const seen = new Map<string, ActionEntry>();
   for (const entry of actions) {
      for (const rawChord of entry.chords) {
         if (rawChord.includes("<leader>")) continue;
         const norm = normalizeChord(rawChord);
         if (!norm) continue;
         const key = `${entry.harness}:${entry.context}:${norm}`;
         const existing = seen.get(key);
         if (existing && existing.action !== entry.action) {
            findings.push({
               severity: "error",
               harness: entry.harness,
               action: entry.action,
               chord: norm,
               conflictsWith: `${existing.harness}:${existing.context}:${existing.action}`,
            });
         } else {
            seen.set(key, entry);
         }
      }
   }

   // 2. Outer mux / terminal layer conflicts.
   const muxByChord = new Map<string, MuxBinding[]>();
   for (const mux of muxBindings) {
      const list = muxByChord.get(mux.chord) ?? [];
      list.push(mux);
      muxByChord.set(mux.chord, list);
   }

   for (const entry of actions) {
      for (const rawChord of entry.chords) {
         if (rawChord.includes("<leader>")) continue;
         const norm = normalizeChord(rawChord);
         const hits = muxByChord.get(norm);
         if (!hits) continue;

         // Check if the same action has another chord that is NOT intercepted by any mux.
         const cleanFallback = entry.chords.find((candidate) => {
            if (candidate === rawChord) return false;
            if (candidate.includes("<leader>")) return true;
            return !muxByChord.has(normalizeChord(candidate));
         });

         for (const hit of hits) {
            const finding: ClashFinding = {
               severity: cleanFallback ? "warn" : "error",
               harness: entry.harness,
               action: entry.action,
               chord: norm,
               conflictsWith: `${hit.layer}:${hit.action} (${hit.rawChord})`,
            };
            if (cleanFallback) finding.fallback = cleanFallback;
            findings.push(finding);
         }
      }
   }

   return findings;
}

function writeTextFile(path: string, content: string): void {
   mkdirSync(dirname(path), { recursive: true });
   writeFileSync(path, content, "utf8");
}

function readJsonObject(path: string): Record<string, unknown> {
   if (!existsSync(path)) return {};
   const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
   if (!isRecord(parsed)) throw new Error(`Expected JSON object in ${path}`);
   return parsed;
}

export interface SyncPaths {
   ompKeybindingsPath: string;
   extensionShortcutsPath: string;
   openCodeCliPath: string;
   claudeKeybindingsPath: string;
}

export function defaultSyncPaths(home = homedir()): SyncPaths {
   return {
      ompKeybindingsPath: join(home, ".omp", "agent", "keybindings.yml"),
      extensionShortcutsPath: join(home, ".omp", "agent", "extension-shortcuts.yml"),
      openCodeCliPath: join(home, ".config", "opencode", "cli.json"),
      claudeKeybindingsPath: join(home, ".claude", "keybindings.json"),
   };
}

export function syncTargets(
   spec: KeymapSpec,
   targets: readonly SyncTarget[],
   paths: SyncPaths,
   options?: { dryRun?: boolean },
): string[] {
   const written: string[] = [];
   const dryRun = options?.dryRun === true;

   if (targets.includes("omp")) {
      const kb = renderOmpKeybindings(spec);
      const ext = renderExtensionShortcuts(spec);
      if (!dryRun) {
         writeTextFile(paths.ompKeybindingsPath, kb);
         writeTextFile(paths.extensionShortcutsPath, ext);
      }
      written.push(paths.ompKeybindingsPath, paths.extensionShortcutsPath);
   }

   if (targets.includes("opencode")) {
      const existing = readJsonObject(paths.openCodeCliPath);
      const merged = mergeOpenCodeCliConfig(existing, spec);
      if (!dryRun) {
         writeTextFile(paths.openCodeCliPath, `${JSON.stringify(merged, null, 2)}\n`);
      }
      written.push(paths.openCodeCliPath);
   }

   if (targets.includes("claude")) {
      const rendered = renderClaudeKeybindings(spec);
      if (!dryRun) {
         writeTextFile(paths.claudeKeybindingsPath, `${JSON.stringify(rendered, null, 2)}\n`);
      }
      written.push(paths.claudeKeybindingsPath);
   }

   return written;
}

function parseCliTargets(raw: string | undefined): SyncTarget[] {
   if (!raw) return [...ALL_TARGETS];
   const parsed: SyncTarget[] = [];
   for (const item of raw.split(",").map((s) => s.trim().toLowerCase())) {
      if (item === "omp" || item === "opencode" || item === "claude") {
         parsed.push(item);
      } else if (item !== "") {
         throw new Error(`Unknown target "${item}". Expected: omp, opencode, claude`);
      }
   }
   return parsed;
}

function main(): void {
   const args = process.argv.slice(2);
   const auditOnly = args.includes("--audit");
   const dryRun = args.includes("--dry-run");
   const targetsArg = args.find((arg) => arg.startsWith("--targets="))?.slice("--targets=".length);
   const specArg = args.find((arg) => arg.startsWith("--spec="))?.slice("--spec=".length);

   const repoRoot = resolve(dirname(new URL(import.meta.url).pathname), "..");
   const specPath = specArg ?? join(repoRoot, "keymap", "codex.yml");
   const localOverride = join(homedir(), ".config", "agent-keymap.local.yml");

   const spec = loadCanonicalKeymap(specPath, localOverride);
   const home = homedir();
   const muxBindings = collectMuxBindings({
      herdrKeysPath: join(home, ".config", "herdr-app", "keys.json"),
      zellijConfigPath: join(home, ".config", "zellij", "config.kdl"),
      tmuxConfigPath: join(home, ".config", "tmux", "tmux.conf"),
   });

   const findings = detectClashes(spec, muxBindings);
   const errors = findings.filter((f) => f.severity === "error");
   const warnings = findings.filter((f) => f.severity === "warn");

   if (auditOnly) {
      console.log(`Audited ${muxBindings.length} outer mux/terminal bindings.`);
      for (const finding of findings) {
         const tag = finding.severity === "error" ? "CLASH" : "WARN ";
         const fb = finding.fallback ? ` (fallback: ${finding.fallback})` : "";
         console.log(
            `[${tag}] ${finding.harness} ${finding.action} (${finding.chord}) <-> ${finding.conflictsWith}${fb}`,
         );
      }
      if (findings.length === 0) console.log("No clashes found.");
      console.log(
         `Summary: ${errors.length} hard clash(es), ${warnings.length} fallback-covered warning(s).`,
      );
      if (errors.length > 0) process.exitCode = 1;
      return;
   }

   if (errors.length > 0) {
      for (const err of errors) {
         console.error(
            `[CLASH] ${err.harness} ${err.action} (${err.chord}) <-> ${err.conflictsWith}`,
         );
      }
      process.exitCode = 1;
      return;
   }

   const targets = parseCliTargets(targetsArg);
   const paths = defaultSyncPaths(home);
   const written = syncTargets(spec, targets, paths, { dryRun });
   const verb = dryRun ? "Would sync" : "Synced";
   for (const file of written) {
      console.log(`${verb} ${file}`);
   }
   if (warnings.length > 0) {
      console.log(
         `Note: ${warnings.length} mux overlap(s) have active fallback chords (run --audit for details).`,
      );
   }
}

if (import.meta.main) {
   main();
}
