/**
 * TODO and Subagents HUD visibility toggles.
 *
 * @author raulcorreia7 <19838093+raulcorreia7@users.noreply.github.com>
 * @version 0.2.0
 * Part of the omp-extensions repo; bundled into
 * ~/.omp/agent/extensions/hud-toggles/index.ts by ./install.sh.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { formatChordLabel, loadExtensionShortcuts } from "../../shared/chords.ts";
import { createInteractiveModeBridge, symbolCell } from "../../shared/omp-host.ts";

/** Default chords avoid Herdr/Zellij Alt+h pane-focus collisions. */
const DEFAULT_SHORTCUTS = {
   toggleTodo: "alt+t",
   toggleSubagents: "alt+s",
   toggleAll: "alt+shift+t",
} as const;

const CONFIG = {
   logTag: "[hud-toggles]",
   hud: { todoVisible: false, agentsVisible: false },
} as const;

const HUD_USAGE = "Usage: /hud [todo|agents|all] [toggle|show|hide]";

type HudTarget = "todo" | "agents" | "all";
type HudAction = "toggle" | "show" | "hide";

interface HudState {
   todoVisible: boolean;
   agentsVisible: boolean;
}

/** Runtime members of the host's interactive mode that this extension touches. */
interface InteractiveModeLike {
   chatContainer: unknown;
   pendingMessagesContainer: unknown;
   todoContainer: unknown;
   subagentContainer: unknown;
   btwContainer: unknown;
   omfgContainer: unknown;
   cleanseContainer: unknown;
   errorBannerContainer: unknown;
   modelCycleContainer: unknown;
   deferredCommandContainer: unknown;
   statusContainer: unknown;
   attachmentChipsContainer: unknown;
   hookWidgetContainerAbove: unknown;
   editorContainer: unknown;
   hookWidgetContainerBelow: unknown;
   composer?: { setRuntimeChildren(children: unknown[]): void };
   ui: { requestRender(force?: boolean): void };
}

const bridge = createInteractiveModeBridge<InteractiveModeLike>({
   namespace: "hud-toggles",
   logTag: CONFIG.logTag,
});

const mountWarned = symbolCell<boolean>(Symbol.for("hud-toggles.mount-warned.v1"));
const hudState = symbolCell<HudState>(Symbol.for("hud-toggles.state.v1"));

const FIXED_VISIBILITY: Partial<Record<HudAction, boolean>> = { show: true, hide: false };

const TARGET_ALIASES: Record<string, HudTarget> = {
   todo: "todo",
   todos: "todo",
   agent: "agents",
   agents: "agents",
   subagent: "agents",
   subagents: "agents",
   all: "all",
   both: "all",
};

const ACTION_ALIASES: Record<string, HudAction> = {
   toggle: "toggle",
   show: "show",
   on: "show",
   hide: "hide",
   off: "hide",
};

interface HudArgs {
   target?: HudTarget | undefined;
   action?: HudAction | undefined;
}

/** Re-mount composer children, omitting HUDs marked invisible. */
function mountComposer(
   mode: InteractiveModeLike,
   visible: { todo: boolean; agents: boolean },
): void {
   const setChildren = mode.composer?.setRuntimeChildren;
   if (typeof setChildren !== "function") {
      if (!mountWarned.get()) {
         mountWarned.set(true);
         console.warn(
            `${CONFIG.logTag} composer.setRuntimeChildren unavailable; HUD toggles disabled.`,
         );
      }
      return;
   }

   setChildren.call(
      mode.composer,
      [
         mode.chatContainer,
         mode.pendingMessagesContainer,
         ...(visible.todo ? [mode.todoContainer] : []),
         ...(visible.agents ? [mode.subagentContainer] : []),
         mode.btwContainer,
         mode.omfgContainer,
         mode.cleanseContainer,
         mode.errorBannerContainer,
         mode.modelCycleContainer,
         mode.deferredCommandContainer,
         mode.statusContainer,
         mode.attachmentChipsContainer,
         mode.hookWidgetContainerAbove,
         mode.editorContainer,
         mode.hookWidgetContainerBelow,
      ].filter(Boolean),
   );
   mode.ui.requestRender(true);
}

/** Apply one (target, action) to a state, returning the next state. */
export function reduceHudState(state: HudState, target: HudTarget, action: HudAction): HudState {
   if (target === "todo") {
      return { ...state, todoVisible: FIXED_VISIBILITY[action] ?? !state.todoVisible };
   }
   if (target === "agents") {
      return { ...state, agentsVisible: FIXED_VISIBILITY[action] ?? !state.agentsVisible };
   }
   if (action === "toggle") {
      const visible = !(state.todoVisible && state.agentsVisible);
      return { todoVisible: visible, agentsVisible: visible };
   }
   const visible = action === "show";
   return { todoVisible: visible, agentsVisible: visible };
}

function hudStateText(state: HudState): string {
   return `HUD: TODO ${state.todoVisible ? "shown" : "hidden"} · Subagents ${state.agentsVisible ? "shown" : "hidden"}`;
}

export function parseHudArgs(args: string): HudArgs {
   const parts = args.trim().toLowerCase().split(/\s+/).filter(Boolean);
   if (parts.length === 0) return {};

   return {
      target: TARGET_ALIASES[parts[0] ?? ""],
      action: parts[1] ? ACTION_ALIASES[parts[1]] : "toggle",
   };
}

function applyHudState(mode: InteractiveModeLike): void {
   const state = hudState.init(() => ({ ...CONFIG.hud }));
   mountComposer(mode, { todo: state.todoVisible, agents: state.agentsVisible });
}

function applyAndNotify(context: ExtensionContext, target: HudTarget, action: HudAction): void {
   bridge.withMode(context, "HUD toggle", (mode) => {
      const next = reduceHudState(
         hudState.init(() => ({ ...CONFIG.hud })),
         target,
         action,
      );
      hudState.set(next);
      applyHudState(mode);
      context.ui.notify(hudStateText(next), "info");
   });
}

function registerHudToggle(pi: ExtensionAPI): void {
   pi.setLabel("HUD Toggle");
   bridge.onReady(applyHudState);

   const shortcuts = loadExtensionShortcuts("hud-toggles", DEFAULT_SHORTCUTS, {
      warn: (msg) => pi.logger.warn(msg),
   });

   pi.registerShortcut(shortcuts.toggleTodo, {
      description: `Toggle TODO HUD (${formatChordLabel(shortcuts.toggleTodo)})`,
      handler: (context) => applyAndNotify(context, "todo", "toggle"),
   });
   pi.registerShortcut(shortcuts.toggleSubagents, {
      description: `Toggle Subagents HUD (${formatChordLabel(shortcuts.toggleSubagents)})`,
      handler: (context) => applyAndNotify(context, "agents", "toggle"),
   });
   pi.registerShortcut(shortcuts.toggleAll, {
      description: `Toggle TODO + Subagents HUDs (${formatChordLabel(shortcuts.toggleAll)})`,
      handler: (context) => applyAndNotify(context, "all", "toggle"),
   });

   pi.registerCommand("hud", {
      description: "Show/hide TODO and Subagents HUDs",
      handler: async (args, context) => {
         const parsed = parseHudArgs(args);
         if (!parsed.target) {
            const help = `${formatChordLabel(shortcuts.toggleTodo)} TODO · ${formatChordLabel(shortcuts.toggleSubagents)} Subagents · ${formatChordLabel(shortcuts.toggleAll)} both`;
            const current = hudStateText(hudState.init(() => ({ ...CONFIG.hud })));
            context.ui.notify(args.trim() ? HUD_USAGE : `${current}\n${help}`, "warning");
            return;
         }
         if (!parsed.action) {
            context.ui.notify(HUD_USAGE, "warning");
            return;
         }
         applyAndNotify(context, parsed.target, parsed.action);
      },
   });
}

export default function hudTogglesExtension(pi: ExtensionAPI): void {
   pi.setLabel("hud-toggles");
   bridge.watch(pi);

   try {
      registerHudToggle(pi);
   } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      pi.logger.warn(`${CONFIG.logTag}: feature registration failed: ${message}`);
   }
}
