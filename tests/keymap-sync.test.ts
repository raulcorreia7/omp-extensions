import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
   detectClashes,
   loadCanonicalKeymap,
   mergeOpenCodeCliConfig,
   parseHerdrKeys,
   parseTmuxRootKeys,
   parseZellijUnlockedKeys,
   renderClaudeKeybindings,
   renderExtensionShortcuts,
   renderOmpKeybindings,
   syncTargets,
} from "../keymap/sync.ts";

const SPEC_PATH = resolve(import.meta.dir, "..", "keymap", "codex.yml");

describe("canonical Codex keymap sync", () => {
   test("canonical spec renders valid omp, OpenCode, and Claude configs with zero intra-harness clashes", () => {
      const spec = loadCanonicalKeymap(SPEC_PATH);
      expect(detectClashes(spec, [])).toEqual([]);

      const ompKb = renderOmpKeybindings(spec);
      expect(ompKb).toContain('tui.editor.undo: ["alt+z", "ctrl+-", "ctrl+_"]');
      expect(ompKb).toContain('app.transcript.search: ["f3", "alt+/"]');
      expect(ompKb).toContain('app.display.reset: ["ctrl+l", "alt+shift+r"]');

      const extYaml = renderExtensionShortcuts(spec);
      expect(extYaml).toContain('decrease: "alt+,"');
      expect(extYaml).toContain('forward: "alt+shift+right"');
      expect(extYaml).toContain('toggleAll: "alt+shift+t"');

      const claude = renderClaudeKeybindings(spec);
      const chat = claude.bindings.find((b) => b.context === "Chat");
      expect(chat?.bindings["alt+z"]).toBe("chat:undo");
      expect(chat?.bindings["ctrl+q"]).toBe("chat:queueSubmit");
      expect(chat?.bindings["alt+m"]).toBe("chat:modelPicker");

      const global = claude.bindings.find((b) => b.context === "Global");
      expect(global?.bindings["ctrl+t"]).toBe("app:toggleTranscript");
      expect(global?.bindings["alt+t"]).toBe("app:toggleTodos");
   });

   test("mergeOpenCodeCliConfig preserves existing user settings and plugins idempotently", () => {
      const spec = loadCanonicalKeymap(SPEC_PATH);
      const existing = {
         animations: true,
         session: { permissions: "autoaccept", sidebar: "hide" },
         plugins: ["./herdr-opencode"],
      };
      const merged = mergeOpenCodeCliConfig(existing, spec);
      expect(merged["animations"]).toBe(true);
      expect((merged["session"] as Record<string, unknown>)["permissions"]).toBe("autoaccept");
      expect((merged["session"] as Record<string, unknown>)["tps"]).toBe(true);
      expect(merged["plugins"]).toEqual(["./herdr-opencode", "./codex-effort"]);

      // Running merge twice does not duplicate ./codex-effort.
      const mergedAgain = mergeOpenCodeCliConfig(merged, spec);
      expect(mergedAgain["plugins"]).toEqual(["./herdr-opencode", "./codex-effort"]);
      expect((mergedAgain["keybinds"] as Record<string, unknown>)["session.toggle.thinking"]).toBe(
         "ctrl+t",
      );
      expect((mergedAgain["keybinds"] as Record<string, unknown>)["prompt.editor"]).toBe(
         "ctrl+g,<leader>e",
      );
   });

   test("detects mux clashes and marks fallback-covered overlaps as warnings", () => {
      const spec = loadCanonicalKeymap(SPEC_PATH);
      const herdr = parseHerdrKeys(
         JSON.stringify({
            global: {
               "alt-h": "pane.go:left",
               "alt-left": "pane.go:left",
               "alt-up": "agent.prev",
            },
         }),
      );
      const zellij = parseZellijUnlockedKeys(`
keybinds clear-defaults=true {
    shared_except "locked" {
        bind "Alt g" { SwitchToMode "Locked"; }
        bind "Alt h" { MoveFocusOrTab "Left"; }
    }
}
`);
      const tmux = parseTmuxRootKeys(`
bind -n M-o set prefix None
bind -n M-, send-keys -H 1b 5b 34 34 3b 33 75
bind -n C-l send-keys C-l
`);

      expect(tmux.map((b) => b.chord)).toEqual(["alt+o"]);
      expect(zellij.map((b) => b.chord)).toEqual(["alt+g", "alt+h"]);

      // On the clash-free canonical spec, only alt+up (which has shift+up fallback) warns.
      const findings = detectClashes(spec, [...herdr, ...zellij, ...tmux]);
      expect(findings.filter((f) => f.severity === "error")).toEqual([]);
      expect(findings.some((f) => f.severity === "warn" && f.chord === "alt+up")).toBe(true);

      // Injecting an alt+h binding triggers a hard error clash against Herdr + Zellij.
      const broken = structuredClone(spec);
      broken.hud.toggleAll = "alt+h";
      const brokenFindings = detectClashes(broken, [...herdr, ...zellij]);
      expect(brokenFindings.some((f) => f.severity === "error" && f.action === "ext.hud.all")).toBe(
         true,
      );
   });

   test("syncTargets writes all target files cleanly and honors machine-local overrides", () => {
      const dir = mkdtempSync(join(tmpdir(), "omp-ext-sync-"));
      try {
         const overridePath = join(dir, "local.yml");
         writeFileSync(overridePath, 'hud:\n  toggleTodo: "alt+k"\n', "utf8");
         const spec = loadCanonicalKeymap(SPEC_PATH, overridePath);

         const paths = {
            ompKeybindingsPath: join(dir, "omp", "keybindings.yml"),
            extensionShortcutsPath: join(dir, "omp", "extension-shortcuts.yml"),
            openCodeCliPath: join(dir, "opencode", "cli.json"),
            claudeKeybindingsPath: join(dir, "claude", "keybindings.json"),
         };
         syncTargets(spec, ["omp", "opencode", "claude"], paths);

         expect(readFileSync(paths.extensionShortcutsPath, "utf8")).toContain(
            'toggleTodo: "alt+k"',
         );
         const oc = JSON.parse(readFileSync(paths.openCodeCliPath, "utf8")) as Record<
            string,
            unknown
         >;
         expect(oc["plugins"]).toEqual(["./codex-effort"]);
         const claude = JSON.parse(readFileSync(paths.claudeKeybindingsPath, "utf8")) as {
            bindings: Array<{ context: string; bindings: Record<string, string | null> }>;
         };
         expect(claude.bindings[0]?.bindings["alt+k"]).toBe("app:toggleTodos");
      } finally {
         rmSync(dir, { recursive: true, force: true });
      }
   });
});
