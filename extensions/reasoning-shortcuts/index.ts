/**
 * Reasoning effort cycling shortcuts (Codex Alt+, / Alt+. parity).
 *
 * @author raulcorreia7 <19838093+raulcorreia7@users.noreply.github.com>
 * @version 0.2.0
 * Part of the omp-extensions repo; bundled into
 * ~/.omp/agent/extensions/reasoning-shortcuts/index.ts by ./install.sh.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { formatChordLabel, loadExtensionShortcuts } from "../../shared/chords.ts";
import { type Direction, modelThinkingLevels, nextThinkingLevel } from "../../shared/efforts.ts";

const DEFAULT_SHORTCUTS = {
   decrease: "alt+,",
   increase: "alt+.",
} as const;

/** Build a shortcut handler that steps the thinking level one notch. */
function cycleHandler(pi: ExtensionAPI, direction: Direction) {
   return (context: ExtensionContext): void => {
      const model = context.models.current();
      const current = pi.getThinkingLevel();
      const next = nextThinkingLevel(current, modelThinkingLevels(model), direction);

      if (next === undefined) {
         context.ui.notify("This model does not support configurable reasoning.", "info");
         return;
      }
      if (next === current) {
         context.ui.notify(`Reasoning: ${next} (${direction > 0 ? "max" : "min"})`, "info");
         return;
      }

      // Host models levels as a string const-enum; values match our vocabulary.
      pi.setThinkingLevel(next as Parameters<typeof pi.setThinkingLevel>[0]);
      context.ui.notify(`Reasoning: ${next}`, "info");
   };
}

export default function reasoningShortcutsExtension(pi: ExtensionAPI): void {
   pi.setLabel("reasoning-shortcuts");

   const shortcuts = loadExtensionShortcuts("reasoning-shortcuts", DEFAULT_SHORTCUTS, {
      warn: (msg) => pi.logger.warn(msg),
   });

   pi.registerShortcut(shortcuts.decrease, {
      description: `Decrease reasoning effort (${formatChordLabel(shortcuts.decrease)})`,
      handler: cycleHandler(pi, -1),
   });
   pi.registerShortcut(shortcuts.increase, {
      description: `Increase reasoning effort (${formatChordLabel(shortcuts.increase)})`,
      handler: cycleHandler(pi, 1),
   });
}
