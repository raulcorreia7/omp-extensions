/**
 * Minimal ambient types for OpenCode v2.5+ runtime TUI plugin API (`@opencode/plugin/tui`).
 * OpenCode resolves `@opencode/plugin/tui` internally at load time.
 */
declare module "@opencode/plugin/tui" {
   export interface OpenCodeTuiCommand {
      id: string;
      title: string;
      group?: string;
      bind?: string;
      palette?: boolean;
      run: (input?: string, event?: unknown) => unknown;
   }

   export interface OpenCodeTuiKeymapLayer {
      mode?: string;
      priority?: number;
      commands: OpenCodeTuiCommand[];
      bindings?: string[];
   }

   export interface OpenCodeTuiContext {
      keymap: {
         layer: (factory: () => OpenCodeTuiKeymapLayer) => void;
      };
      ui: {
         toast: {
            show: (input: {
               title?: string;
               message: string;
               variant?: "info" | "success" | "warning" | "error";
               duration?: number;
            }) => void;
         };
         model: {
            current: () => { providerID: string; modelID: string; variant?: string } | undefined;
            variant: {
               list: () => readonly string[];
               set: (variant: string | undefined) => boolean;
            };
         };
      };
   }

   export interface OpenCodeTuiPluginDefinition {
      id: string;
      setup: (context: OpenCodeTuiContext) => void | (() => void) | Promise<void | (() => void)>;
   }

   export const Plugin: {
      define: (definition: OpenCodeTuiPluginDefinition) => OpenCodeTuiPluginDefinition;
   };
}
