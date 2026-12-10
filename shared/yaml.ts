/**
 * Minimal boundary-validated YAML parsing via Bun's built-in YAML runtime.
 */
import { existsSync, readFileSync } from "node:fs";

declare const Bun: { YAML: { parse(text: string): unknown } };

export type YamlRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is YamlRecord {
   return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parse YAML text into a mapping; empty documents return an empty object. */
export function parseYamlRecord(text: string, source: string): YamlRecord {
   if (text.trim() === "") return {};

   let parsed: unknown;
   try {
      parsed = Bun.YAML.parse(text);
   } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid YAML in ${source}: ${detail}`, { cause: error });
   }

   if (parsed === null || parsed === undefined) return {};
   if (!isRecord(parsed)) {
      throw new Error(`Expected a YAML mapping in ${source}`);
   }
   return parsed;
}

/** Read a YAML mapping from disk; returns undefined when the file does not exist. */
export function readYamlRecord(path: string): YamlRecord | undefined {
   if (!existsSync(path)) return undefined;
   return parseYamlRecord(readFileSync(path, "utf8"), path);
}
