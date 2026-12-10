/**
 * Subagent focus cycling shortcuts.
 *
 * @author raulcorreia7 <19838093+raulcorreia7@users.noreply.github.com>
 * @version 0.2.0
 * Part of the omp-extensions repo; bundled into
 * ~/.omp/agent/extensions/agent-cycle/index.ts by ./install.sh.
 */
import type { AgentRef, ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { formatChordLabel, loadExtensionShortcuts } from "../../shared/chords.ts";
import { createInteractiveModeBridge } from "../../shared/omp-host.ts";

const LOG_TAG = "[agent-cycle]";

/**
 * Defaults use Alt+Shift+Arrows to avoid collisions with:
 * - Herdr-app global pane/agent chords (Alt+Left/Right/Up/Down)
 * - Editor word movement (Alt+Left/Right)
 * - Codex/omp dequeue queued message (Alt+Up)
 */
const DEFAULT_SHORTCUTS = {
   forward: "alt+shift+right",
   backward: "alt+shift+left",
   home: "alt+shift+up",
} as const;

type CycleDirection = -1 | 1;

/** Runtime members of the host's interactive mode that this extension touches. */
interface InteractiveModeLike {
   readonly focusedAgentId?: string;
   focusAgentSession(agentId: string): Promise<void>;
   unfocusSession(): Promise<void>;
}

interface AgentRegistryLike {
   global(): { list(): readonly AgentRef[] };
}

const bridge = createInteractiveModeBridge<InteractiveModeLike>({
   namespace: "agent-cycle",
   logTag: LOG_TAG,
});

// Registry refs that can hold the main view: advisors are transcript-only rows,
// the main session is the ambient view, and aborted agents have no live session.
const UNFOCUSABLE_KINDS: Record<string, true> = { advisor: true, main: true };
const UNFOCUSABLE_STATUSES: Record<string, true> = { aborted: true };

/** Wrap-aware neighbor selection; an unfocused view enters from the near edge. */
export function neighborAgentId(
   agents: readonly AgentRef[],
   focusedId: string | undefined,
   direction: CycleDirection,
): string {
   const index = focusedId ? agents.findIndex((agent) => agent.id === focusedId) : -1;
   const edge = direction > 0 ? agents[0] : agents[agents.length - 1];
   const picked = index < 0 ? edge : agents[(index + direction + agents.length) % agents.length];

   if (!picked) throw new Error("no agents to focus");
   return picked.id;
}

async function focusNeighbor(
   context: ExtensionContext,
   registry: AgentRegistryLike,
   direction: CycleDirection,
): Promise<void> {
   await bridge.withMode(context, "Agent cycling", async (mode) => {
      // Roster order: spawn time first, id as tiebreaker. Parked/aborted refs have no live session.
      const agents = [...registry.global().list()]
         .filter(
            (ref) =>
               ref.session !== null &&
               !UNFOCUSABLE_KINDS[ref.kind] &&
               !UNFOCUSABLE_STATUSES[ref.status],
         )
         .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id));

      if (agents.length === 0) {
         context.ui.notify("No subagents in this session.", "info");
         return;
      }

      try {
         await mode.focusAgentSession(neighborAgentId(agents, mode.focusedAgentId, direction));
      } catch (error) {
         context.ui.notify(
            `Agent focus failed: ${error instanceof Error ? error.message : String(error)}`,
            "warning",
         );
      }
   });
}

async function returnToMain(context: ExtensionContext): Promise<void> {
   const mode = bridge.get();
   if (!mode?.focusedAgentId) return;

   try {
      await mode.unfocusSession();
   } catch (error) {
      context.ui.notify(
         `Return to main failed: ${error instanceof Error ? error.message : String(error)}`,
         "warning",
      );
   }
}

export default function agentCycleExtension(pi: ExtensionAPI): void {
   pi.setLabel("agent-cycle");
   bridge.watch(pi);

   const host = pi.pi as unknown as { AgentRegistry?: AgentRegistryLike };
   const registry = host.AgentRegistry;
   if (!registry) {
      pi.logger.warn(`${LOG_TAG} AgentRegistry export unavailable; agent cycling disabled.`);
      return;
   }

   const shortcuts = loadExtensionShortcuts("agent-cycle", DEFAULT_SHORTCUTS, {
      warn: (msg) => pi.logger.warn(msg),
   });

   pi.registerShortcut(shortcuts.forward, {
      description: `View next subagent (${formatChordLabel(shortcuts.forward)})`,
      handler: (context) => focusNeighbor(context, registry, 1),
   });
   pi.registerShortcut(shortcuts.backward, {
      description: `View previous subagent (${formatChordLabel(shortcuts.backward)})`,
      handler: (context) => focusNeighbor(context, registry, -1),
   });
   pi.registerShortcut(shortcuts.home, {
      description: `Return to main session (${formatChordLabel(shortcuts.home)})`,
      handler: (context) => returnToMain(context),
   });
}
