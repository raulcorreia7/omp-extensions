/**
 * Canonical chord normalization, display formatting, and shared extension shortcut loading.
 */
import { homedir } from "node:os";
import { join } from "node:path";
import { isRecord, readYamlRecord } from "./yaml.ts";

const MODIFIER_ORDER = ["ctrl", "shift", "alt", "super"] as const;
type Modifier = (typeof MODIFIER_ORDER)[number];

const MODIFIER_ALIASES: Record<string, Modifier> = {
   ctrl: "ctrl",
   control: "ctrl",
   c: "ctrl",
   shift: "shift",
   s: "shift",
   alt: "alt",
   opt: "alt",
   option: "alt",
   meta: "alt",
   m: "alt",
   super: "super",
   cmd: "super",
   command: "super",
   win: "super",
};

const KEY_ALIASES: Record<string, string> = {
   esc: "escape",
   escape: "escape",
   ret: "enter",
   return: "enter",
   enter: "enter",
   cr: "enter",
   spc: "space",
   space: "space",
   " ": "space",
   pgup: "pageup",
   page_up: "pageup",
   pageup: "pageup",
   kppageup: "pageup",
   pgdn: "pagedown",
   pgdown: "pagedown",
   page_down: "pagedown",
   pagedown: "pagedown",
   kppagedown: "pagedown",
   bs: "backspace",
   backspace: "backspace",
   del: "delete",
   delete: "delete",
   ins: "insert",
   insert: "insert",
   plus: "+",
   minus: "-",
   comma: ",",
   period: ".",
   dot: ".",
   slash: "/",
};

const DEFAULT_SHORTCUTS_PATH = join(homedir(), ".omp", "agent", "extension-shortcuts.yml");

function splitChordTokens(raw: string): string[] {
   const trimmed = raw.trim();
   if (trimmed === "") return [];

   // Support both "+" (omp/opencode/claude) and "-" (herdr/codex) separators without breaking literal "-" or "+".
   const sep = trimmed.includes("+") ? "+" : trimmed.includes("-") && trimmed.length > 1 ? "-" : "";
   if (sep === "") return [trimmed];

   const parts: string[] = [];
   let index = 0;
   while (index < trimmed.length) {
      const next = trimmed.indexOf(sep, index);
      if (next === -1) {
         parts.push(trimmed.slice(index));
         break;
      }
      if (next === index) {
         // Leading or trailing literal separator (e.g. "ctrl++" or "ctrl--").
         parts.push(sep);
         index = next + 1;
         continue;
      }
      parts.push(trimmed.slice(index, next));
      index = next + 1;
      if (index === trimmed.length) parts.push(sep);
   }
   return parts.filter((part) => part.length > 0);
}

/**
 * Normalize a single keystroke into canonical `ctrl+shift+alt+super+<key>` lowercase form.
 * Multi-stroke chords (space-separated) normalize each stroke independently.
 */
export function normalizeChord(chord: string): string {
   const strokes = chord.trim().split(/\s+/).filter(Boolean);
   if (strokes.length === 0) return "";
   if (strokes.length > 1) return strokes.map(normalizeChord).join(" ");

   const tokens = splitChordTokens(strokes[0] ?? "");
   if (tokens.length === 0) return "";

   const modifiers = new Set<Modifier>();
   let keyToken = "";

   for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i] ?? "";
      const lowered = token.toLowerCase();
      const isLast = i === tokens.length - 1;
      const mod = !isLast ? MODIFIER_ALIASES[lowered] : undefined;
      if (mod !== undefined) {
         modifiers.add(mod);
      } else {
         keyToken = KEY_ALIASES[lowered] ?? lowered;
      }
   }

   const ordered = MODIFIER_ORDER.filter((mod) => modifiers.has(mod));
   return [...ordered, keyToken].filter(Boolean).join("+");
}

/** Turns "alt+shift+right" into "Alt+Shift+Right" for descriptions and help text. */
export function formatChordLabel(chord: string): string {
   return chord
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((stroke) =>
         stroke
            .split("+")
            .map((part) => (part.length > 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part))
            .join("+"),
      )
      .join(" ");
}

export interface LoadShortcutsOptions {
   /** Explicit YAML file path; defaults to $OMP_EXTENSION_SHORTCUTS or ~/.omp/agent/extension-shortcuts.yml. */
   configPath?: string;
   /** Optional warning sink for malformed overrides. */
   warn?: (message: string) => void;
}

/**
 * Resolve extension shortcut chords from the shared YAML config, falling back
 * per-key to `defaults` when the file or key is absent.
 *
 * File shape:
 * ```yaml
 * reasoning-shortcuts:
 *   decrease: alt+,
 *   increase: alt+.
 * ```
 */
export function loadExtensionShortcuts<T extends Record<string, string>>(
   namespace: string,
   defaults: T,
   options?: LoadShortcutsOptions,
): T {
   const path =
      options?.configPath ?? process.env["OMP_EXTENSION_SHORTCUTS"] ?? DEFAULT_SHORTCUTS_PATH;
   let root: Record<string, unknown> | undefined;
   try {
      root = readYamlRecord(path);
   } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      options?.warn?.(`[${namespace}] ignoring invalid shortcuts file (${path}): ${detail}`);
      return { ...defaults };
   }

   if (!root) return { ...defaults };
   const section = root[namespace];
   if (!isRecord(section)) return { ...defaults };

   const resolved: Record<string, string> = { ...defaults };
   for (const key of Object.keys(defaults)) {
      const candidate = section[key];
      if (typeof candidate === "string" && candidate.trim() !== "") {
         resolved[key] = candidate.trim();
      }
   }
   return resolved as T;
}
