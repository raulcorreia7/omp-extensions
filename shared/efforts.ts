/**
 * Canonical reasoning effort ordering and clamped directional stepping.
 *
 * Shared across harnesses (omp `reasoning-shortcuts`, opencode `codex-effort`)
 * so Alt+, / Alt+. step identically everywhere without wrapping through "off".
 */
export type ReasoningLevel = "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
export type ThinkingLevel = "off" | ReasoningLevel;
export type Direction = -1 | 1;

export const REASONING_LEVELS: readonly ReasoningLevel[] = [
   "minimal",
   "low",
   "medium",
   "high",
   "xhigh",
   "max",
];

export const THINKING_LEVELS: readonly ThinkingLevel[] = ["off", ...REASONING_LEVELS];

const VARIANT_RANK: Readonly<Record<string, number>> = {
   off: 0,
   none: 0,
   minimal: 1,
   low: 2,
   medium: 3,
   med: 3,
   high: 4,
   xhigh: 5,
   max: 6,
};

export function isReasoningLevel(value: unknown): value is ReasoningLevel {
   if (typeof value !== "string") return false;
   return (REASONING_LEVELS as readonly string[]).includes(value);
}

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
   return value === "off" || isReasoningLevel(value);
}

export function supportedEfforts(thinking: unknown): ReasoningLevel[] {
   let efforts: unknown;
   if (typeof thinking === "object" && thinking !== null && "efforts" in thinking) {
      efforts = thinking.efforts;
   }
   const values = Array.isArray(thinking) ? thinking : Array.isArray(efforts) ? efforts : [];
   return values.filter(isReasoningLevel);
}

/** Levels the live omp model advertises, "off" first; empty when it has no knob. */
export function modelThinkingLevels(
   model: { thinking?: unknown } | undefined,
): readonly ThinkingLevel[] {
   const levels = supportedEfforts(model?.thinking);
   return levels.length === 0 ? [] : ["off", ...levels];
}

/**
 * Step one supported omp thinking level in `direction`, clamped at the ends
 * (no wrap through "off"). A current level outside the advertised set (e.g.
 * the host's "auto") ranks by canonical order so the step lands on a real level.
 */
export function nextThinkingLevel(
   current: unknown,
   levels: readonly ThinkingLevel[],
   direction: Direction,
): ThinkingLevel | undefined {
   if (levels.length === 0) return undefined;

   const currentLevel = isThinkingLevel(current) ? current : "off";
   const currentIndex = levels.indexOf(currentLevel);
   if (currentIndex >= 0) {
      const nextIndex = Math.min(Math.max(currentIndex + direction, 0), levels.length - 1);
      return levels[nextIndex];
   }

   const currentRank = THINKING_LEVELS.indexOf(currentLevel);
   if (direction > 0) {
      for (const level of levels) {
         if (THINKING_LEVELS.indexOf(level) > currentRank) return level;
      }
      return levels[levels.length - 1];
   }

   for (let index = levels.length - 1; index >= 0; index -= 1) {
      const level = levels[index];
      if (level !== undefined && THINKING_LEVELS.indexOf(level) < currentRank) return level;
   }
   return levels[0];
}

/** Sort arbitrary variant names by canonical effort order, keeping unknown names in original order. */
export function orderVariants(variants: readonly string[]): string[] {
   const indexed = variants.map((name, index) => ({
      name,
      index,
      rank: VARIANT_RANK[name.toLowerCase()],
   }));
   indexed.sort((a, b) => {
      if (a.rank !== undefined && b.rank !== undefined) return a.rank - b.rank || a.index - b.index;
      if (a.rank !== undefined) return -1;
      if (b.rank !== undefined) return 1;
      return a.index - b.index;
   });
   return indexed.map((entry) => entry.name);
}

/**
 * Step one model variant in `direction` (clamped at both ends), matching Codex's Alt+, / Alt+.
 * When `current` is undefined (model default), stepping down lands on the lowest variant
 * and stepping up lands on the highest-or-first higher variant (first element if none active).
 */
export function nextVariant(
   current: string | undefined,
   variants: readonly string[],
   direction: Direction,
): string | undefined {
   const ordered = orderVariants(variants);
   if (ordered.length === 0) return undefined;

   const currentIndex = current !== undefined ? ordered.indexOf(current) : -1;
   if (currentIndex >= 0) {
      const nextIndex = Math.min(Math.max(currentIndex + direction, 0), ordered.length - 1);
      return ordered[nextIndex];
   }

   return direction > 0 ? ordered[0] : ordered[ordered.length - 1];
}
