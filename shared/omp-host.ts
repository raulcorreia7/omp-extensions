/**
 * Reload-safe globalThis cells and InteractiveMode lifecycle bridge for omp extensions.
 *
 * Isolates the single untyped host seam (`pi.pi.InteractiveMode.prototype.init`)
 * so individual extensions never duplicate capture or monkey-patch plumbing.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";

/** State slot on globalThis under a registered symbol; survives extension reloads. */
export interface Cell<T> {
   get(): T | undefined;
   set(value: T | undefined): void;
   /** Return the existing value, or create and store it on first access. */
   init(create: () => T): T;
}

export function symbolCell<T>(key: symbol): Cell<T> {
   // Untyped by necessity: globalThis holds live extension state across reloads.
   const table = globalThis as unknown as Record<symbol, T | undefined>;
   return {
      get: () => table[key],
      set: (value) => {
         if (value === undefined) delete table[key];
         else table[key] = value;
      },
      init: (create) => {
         const existing = table[key];
         if (existing !== undefined) return existing;
         const created = create();
         table[key] = created;
         return created;
      },
   };
}

export interface InteractiveModeBridge<TMode> {
   /** Hook InteractiveMode.prototype.init once to capture the live instance. */
   watch(pi: ExtensionAPI): void;
   /** Run listener immediately if already captured, otherwise on first capture. */
   onReady(listener: (mode: TMode) => void): void;
   /** Current captured interactive mode, if any. */
   get(): TMode | undefined;
   /** Run `work` with the captured mode, or notify when interactive mode is unavailable. */
   withMode<TResult>(
      context: ExtensionContext,
      feature: string,
      work: (mode: TMode) => TResult,
   ): TResult | undefined;
}

export interface BridgeOptions {
   /** Unique symbol namespace (typically the extension name). */
   namespace: string;
   /** Prefix for diagnostic log lines, e.g. "[hud-toggles]". */
   logTag: string;
}

export function createInteractiveModeBridge<TMode>(
   options: BridgeOptions,
): InteractiveModeBridge<TMode> {
   const captured = symbolCell<TMode>(Symbol.for(`${options.namespace}.mode.v1`));
   const listeners = symbolCell<Set<(mode: TMode) => void>>(
      Symbol.for(`${options.namespace}.listeners.v1`),
   );
   const patchedFlag = Symbol.for(`${options.namespace}.patched.v1`);

   function capture(mode: TMode): void {
      captured.set(mode);
      const pending = listeners.get();
      listeners.set(undefined);
      if (!pending) return;

      for (const listener of pending) {
         try {
            listener(mode);
         } catch (error) {
            console.warn(`${options.logTag} interactive-mode listener failed:`, error);
         }
      }
   }

   function watch(pi: ExtensionAPI): void {
      // Untyped at the boundary: the host namespace shape is not part of the
      // extension type contract; validated by the presence check below.
      const host = pi.pi as {
         InteractiveMode?: { prototype?: { init?: (...args: unknown[]) => Promise<unknown> } };
      };
      const prototype = host.InteractiveMode?.prototype;
      const init = prototype?.init;

      if (!init) {
         pi.logger.warn(
            `${options.logTag} InteractiveMode.init unavailable; OMP internals may have changed.`,
         );
         return;
      }

      const patchable = prototype as { init?: (...args: unknown[]) => Promise<unknown> };
      const flags = patchable as Record<symbol, unknown>;
      if (flags[patchedFlag]) return;

      patchable.init = async function (this: TMode, ...args: unknown[]) {
         const result = await init.apply(this, args);
         capture(this);
         return result;
      };
      flags[patchedFlag] = true;
   }

   function onReady(listener: (mode: TMode) => void): void {
      const current = captured.get();
      if (current !== undefined) {
         listener(current);
         return;
      }
      const pending = listeners.init(() => new Set<(mode: TMode) => void>());
      pending.add(listener);
   }

   function withMode<TResult>(
      context: ExtensionContext,
      feature: string,
      work: (mode: TMode) => TResult,
   ): TResult | undefined {
      const mode = captured.get();
      if (mode === undefined) {
         context.ui.notify(`${feature}: interactive mode is not available.`, "warning");
         return undefined;
      }
      return work(mode);
   }

   return {
      watch,
      onReady,
      get: () => captured.get(),
      withMode,
   };
}
