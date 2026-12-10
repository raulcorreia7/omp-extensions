/**
 * Rewrite retired transcript rows after expansion/visibility gestures, and
 * make tool execution cards expand/collapse on click. Click routing
 * monkey-patches host internals at runtime; no OMP source changes.
 *
 * @author raulcorreia7 <19838093+raulcorreia7@users.noreply.github.com>
 * @version 0.2.0
 * Part of the omp-extensions repo; bundled into
 * ~/.omp/agent/extensions/expand-refresh/index.ts by ./install.sh.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { lookup } from "@oh-my-pi/pi-coding-agent/config/registry";
import { createInteractiveModeBridge } from "../../shared/omp-host.ts";

const LOG_TAG = "[expand-refresh]";

/** A tool result block: the host's ToolExecutionComponent surface we touch. */
interface ToolBlockLike {
   setExpanded(expanded: boolean): void;
   getClickFocusAgentIds(): string[];
}

/** Runtime members of the host's interactive mode that this extension touches. */
interface InteractiveModeLike {
   readonly chatContainer?: {
      resetStableEmission?: () => void;
      children?: readonly unknown[];
   };
   showStatus(message: string, options?: { dim?: boolean }): void;
   ui: { resetDisplay(): void; requestRender(force?: boolean): void };
   resolveViewportClickCandidates?(index: number): string[];
   setClickHoverId?(id: string | undefined): void;
}

const bridge = createInteractiveModeBridge<InteractiveModeLike>({
   namespace: "expand-refresh",
   logTag: LOG_TAG,
});

const TOOL_PATCHED = Symbol.for("expand-refresh.tool-patched.v1");

/** Host status prefix for the ctrl+o gesture. */
const EXPAND_GESTURE = "Tool output expansion: ";

const installed = new WeakSet<object>();

/** Pair scrollback-clearing replays with the emission-ledger reset, including ctrl+o. */
function installRefresh(mode: InteractiveModeLike): void {
   const ui = mode.ui;
   if (typeof ui?.resetDisplay !== "function" || installed.has(ui)) return;
   installed.add(ui);

   const resetDisplay = ui.resetDisplay.bind(ui);
   ui.resetDisplay = () => {
      mode.chatContainer?.resetStableEmission?.();
      resetDisplay();
   };

   const showStatus = mode.showStatus.bind(mode);
   mode.showStatus = (message, options) => {
      showStatus(message, options);
      if (message.startsWith(EXPAND_GESTURE)) mode.ui.resetDisplay();
   };
}

// ── Click-to-expand for tool execution cards ─────────────────────────────

const TOGGLE_SENTINEL = "@omp:toggle-tool:";

type ToolProto = Record<symbol, unknown> & {
   getClickFocusAgentIds(this: ToolBlockLike): string[];
   setExpanded(this: ToolBlockLike, expanded: boolean): void;
};

const clickIdBy = new WeakMap<object, string>();
let clickIdCounter = 0;
const expandedBy = new WeakMap<object, boolean>();
let pendingToggle: ToolBlockLike | undefined;
const clickInstalled = new WeakSet<object>();

function isToolBlock(value: unknown): value is ToolBlockLike {
   return (
      typeof value === "object" &&
      value !== null &&
      "setExpanded" in value &&
      "getClickFocusAgentIds" in value
   );
}

function toolBlocks(mode: InteractiveModeLike): ToolBlockLike[] {
   const children = mode.chatContainer?.children ?? [];
   return children.filter(isToolBlock);
}

function clickIdFor(block: object): string {
   const existing = clickIdBy.get(block);
   if (existing !== undefined) return existing;
   clickIdCounter += 1;
   const id = `${TOGGLE_SENTINEL}${clickIdCounter}`;
   clickIdBy.set(block, id);
   return id;
}

/** Wrap the tool block prototype once: sentinel ids and expansion shadow state. */
function patchToolPrototype(block: ToolBlockLike): void {
   const proto: ToolProto = Object.getPrototypeOf(block);
   if (proto[TOOL_PATCHED]) return;

   const getIds = proto.getClickFocusAgentIds;
   const setExpanded = proto.setExpanded;

   proto.getClickFocusAgentIds = function (this: ToolBlockLike): string[] {
      const ids = getIds.call(this);
      if (ids.length > 0) return ids;
      return [clickIdFor(this)];
   };
   proto.setExpanded = function (this: ToolBlockLike, expanded: boolean): void {
      expandedBy.set(this, expanded);
      setExpanded.call(this, expanded);
   };
   proto[TOOL_PATCHED] = true;
}

function toggleToolBlock(mode: InteractiveModeLike, block: ToolBlockLike): void {
   const expanded = expandedBy.get(block) ?? false;
   block.setExpanded(!expanded);
   mode.ui.resetDisplay();
}

function installClickToExpand(mode: InteractiveModeLike): void {
   for (const block of toolBlocks(mode)) {
      patchToolPrototype(block);
   }
   if (clickInstalled.has(mode)) return;

   const resolve = mode.resolveViewportClickCandidates?.bind(mode);
   const hover = mode.setClickHoverId?.bind(mode);
   if (!resolve || !hover) {
      console.warn(`${LOG_TAG} click-to-expand seams unavailable; OMP internals may have changed`);
      return;
   }
   clickInstalled.add(mode);

   mode.resolveViewportClickCandidates = (index) => {
      const ids = resolve(index);
      const ours = ids.find((id) => id.startsWith(TOGGLE_SENTINEL));
      if (ours !== undefined) {
         pendingToggle = toolBlocks(mode).find((block) => clickIdFor(block) === ours);
         queueMicrotask(() => {
            pendingToggle = undefined;
         });
      }
      return ids;
   };

   mode.setClickHoverId = (id) => {
      pendingToggle = undefined;
      hover(id);
   };

   const showStatus = mode.showStatus.bind(mode);
   mode.showStatus = (message, options) => {
      const block = pendingToggle;
      if (block) {
         pendingToggle = undefined;
         toggleToolBlock(mode, block);
         return;
      }
      showStatus(message, options);
   };
}

/** Clicks never reach the app while tui.mouse is off; say so once at load. */
function warnIfClicksDisabled(pi: ExtensionAPI): void {
   try {
      const mouse = lookup("tui.mouse");
      const scope = pi.pi as unknown as Parameters<NonNullable<typeof mouse>["get"]>[0];
      if (mouse && mouse.get(scope) === false) {
         pi.logger.warn(
            `${LOG_TAG} tui.mouse is off, so clicks never reach the app; enable it for click-to-expand`,
         );
      }
   } catch {
      // Settings shapes are host-owned; a mismatch degrades to silence.
   }
}

export default function expandRefreshExtension(pi: ExtensionAPI): void {
   pi.setLabel("Expand Refresh");
   warnIfClicksDisabled(pi);

   bridge.watch(pi);
   bridge.onReady(installRefresh);
   bridge.onReady(installClickToExpand);
   pi.on("tool_call", async () => {
      bridge.onReady(installClickToExpand);
   });
   pi.on("tool_result", async () => {
      bridge.onReady(installClickToExpand);
   });
   if (!pi.pi) pi.logger.warn(`${LOG_TAG} pi namespace unavailable; no-op`);
}
