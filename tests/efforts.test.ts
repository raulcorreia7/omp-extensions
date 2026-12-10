import { describe, expect, test } from "bun:test";
import {
   modelThinkingLevels,
   nextThinkingLevel,
   nextVariant,
   orderVariants,
} from "../shared/efforts.ts";

describe("omp thinking level stepping", () => {
   test("clamps at both ends without wrapping through off", () => {
      const levels = modelThinkingLevels({ thinking: { efforts: ["low", "medium", "xhigh"] } });
      expect(levels).toEqual(["off", "low", "medium", "xhigh"]);
      expect(nextThinkingLevel("off", levels, -1)).toBe("off");
      expect(nextThinkingLevel("off", levels, 1)).toBe("low");
      expect(nextThinkingLevel("xhigh", levels, 1)).toBe("xhigh");
      expect(nextThinkingLevel("xhigh", levels, -1)).toBe("medium");
   });

   test("handles auto and unadvertised intermediate levels deterministically", () => {
      const levels = modelThinkingLevels({ thinking: { efforts: ["low", "xhigh"] } });
      expect(nextThinkingLevel("auto", levels, 1)).toBe("low");
      expect(nextThinkingLevel("medium", levels, 1)).toBe("xhigh");
      expect(nextThinkingLevel("medium", levels, -1)).toBe("low");
      expect(nextThinkingLevel("low", [], 1)).toBeUndefined();
   });
});

describe("OpenCode variant stepping", () => {
   test("sorts variants in canonical Codex effort order and clamps without wrap", () => {
      expect(orderVariants(["xhigh", "low", "max", "medium", "custom"])).toEqual([
         "low",
         "medium",
         "xhigh",
         "max",
         "custom",
      ]);

      const variants = ["xhigh", "low", "medium"];
      expect(nextVariant("low", variants, -1)).toBe("low");
      expect(nextVariant("low", variants, 1)).toBe("medium");
      expect(nextVariant("medium", variants, 1)).toBe("xhigh");
      expect(nextVariant("xhigh", variants, 1)).toBe("xhigh");
      expect(nextVariant(undefined, variants, 1)).toBe("low");
      expect(nextVariant(undefined, variants, -1)).toBe("xhigh");
      expect(nextVariant("low", [], 1)).toBeUndefined();
   });
});
