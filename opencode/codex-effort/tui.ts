/**
 * OpenCode v2.5+ TUI plugin: Codex-style directional reasoning effort shortcuts (Alt+, / Alt+.).
 *
 * Shares the exact effort ordering and shortcut config as omp's `reasoning-shortcuts`
 * extension so Alt+, / Alt+. step identically across Codex, omp, and OpenCode.
 *
 * @author raulcorreia7 <19838093+raulcorreia7@users.noreply.github.com>
 * @version 0.1.0
 * Bundled into ~/.config/opencode/codex-effort/tui.js by ./install.sh.
 */
import { type OpenCodeTuiContext, Plugin } from "@opencode/plugin/tui";
import { formatChordLabel, loadExtensionShortcuts } from "../../shared/chords.ts";
import { type Direction, nextVariant } from "../../shared/efforts.ts";

const DEFAULT_SHORTCUTS = {
   decrease: "alt+,",
   increase: "alt+.",
} as const;

function stepVariant(context: OpenCodeTuiContext, direction: Direction): void {
   const selected = context.ui.model.current();
   if (!selected) {
      context.ui.toast.show({ message: "No model selected.", variant: "info" });
      return;
   }

   const variants = context.ui.model.variant.list();
   const next = nextVariant(selected.variant, variants, direction);
   if (next === undefined) {
      context.ui.toast.show({
         message: "This model does not support configurable reasoning.",
         variant: "info",
      });
      return;
   }

   if (next === selected.variant) {
      context.ui.toast.show({
         message: `Reasoning: ${next} (${direction > 0 ? "max" : "min"})`,
         variant: "info",
      });
      return;
   }

   if (!context.ui.model.variant.set(next)) {
      context.ui.toast.show({ message: `Failed to set reasoning: ${next}`, variant: "warning" });
      return;
   }
   context.ui.toast.show({ message: `Reasoning: ${next}`, variant: "info" });
}

export default Plugin.define({
   id: "codex-effort",
   setup(context) {
      const shortcuts = loadExtensionShortcuts("reasoning-shortcuts", DEFAULT_SHORTCUTS);

      context.keymap.layer(() => ({
         mode: "global",
         priority: 20,
         commands: [
            {
               id: "codex.effort.decrease",
               title: `Decrease reasoning effort (${formatChordLabel(shortcuts.decrease)})`,
               group: "Model",
               bind: shortcuts.decrease,
               palette: true,
               run: () => stepVariant(context, -1),
            },
            {
               id: "codex.effort.increase",
               title: `Increase reasoning effort (${formatChordLabel(shortcuts.increase)})`,
               group: "Model",
               bind: shortcuts.increase,
               palette: true,
               run: () => stepVariant(context, 1),
            },
         ],
         bindings: ["codex.effort.decrease", "codex.effort.increase"],
      }));
   },
});
