import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatChordLabel, loadExtensionShortcuts, normalizeChord } from "../shared/chords.ts";

describe("normalizeChord", () => {
   test("canonicalizes modifier order and aliases across harnesses", () => {
      expect(normalizeChord("Option+Shift+Ctrl+Z")).toBe("ctrl+shift+alt+z");
      expect(normalizeChord("meta+,")).toBe("alt+,");
      expect(normalizeChord("M-.")).toBe("alt+.");
      expect(normalizeChord("C-g")).toBe("ctrl+g");
      expect(normalizeChord("alt-shift-right")).toBe("shift+alt+right");
      expect(normalizeChord("esc")).toBe("escape");
      expect(normalizeChord("return")).toBe("enter");
      expect(normalizeChord("PgUp")).toBe("pageup");
   });

   test("preserves literal separator keys and multi-stroke chords", () => {
      expect(normalizeChord("ctrl+-")).toBe("ctrl+-");
      expect(normalizeChord("ctrl--")).toBe("ctrl+-");
      expect(normalizeChord("ctrl++")).toBe("ctrl++");
      expect(normalizeChord("ctrl+x ctrl+e")).toBe("ctrl+x ctrl+e");
   });
});

describe("formatChordLabel", () => {
   test("capitalizes each chord part cleanly", () => {
      expect(formatChordLabel("alt+shift+right")).toBe("Alt+Shift+Right");
      expect(formatChordLabel("alt+,")).toBe("Alt+,");
   });
});

describe("loadExtensionShortcuts", () => {
   test("merges valid overrides and falls back cleanly on missing or broken files", () => {
      const dir = mkdtempSync(join(tmpdir(), "omp-ext-chords-"));
      try {
         const validPath = join(dir, "valid.yml");
         writeFileSync(
            validPath,
            'reasoning-shortcuts:\n  decrease: "alt+["\n  ignored: 123\n',
            "utf8",
         );
         expect(
            loadExtensionShortcuts(
               "reasoning-shortcuts",
               { decrease: "alt+,", increase: "alt+." },
               { configPath: validPath },
            ),
         ).toEqual({ decrease: "alt+[", increase: "alt+." });

         // Missing file returns defaults.
         expect(
            loadExtensionShortcuts(
               "reasoning-shortcuts",
               { decrease: "alt+,", increase: "alt+." },
               { configPath: join(dir, "missing.yml") },
            ),
         ).toEqual({ decrease: "alt+,", increase: "alt+." });

         // Malformed YAML warns and returns defaults rather than crashing extension startup.
         const badPath = join(dir, "bad.yml");
         writeFileSync(badPath, "- not-a-mapping\n", "utf8");
         const warnings: string[] = [];
         expect(
            loadExtensionShortcuts(
               "reasoning-shortcuts",
               { decrease: "alt+,", increase: "alt+." },
               { configPath: badPath, warn: (msg) => warnings.push(msg) },
            ),
         ).toEqual({ decrease: "alt+,", increase: "alt+." });
         expect(warnings.length).toBe(1);
      } finally {
         rmSync(dir, { recursive: true, force: true });
      }
   });
});
