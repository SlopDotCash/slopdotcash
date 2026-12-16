import { describe, expect, it } from "vitest";
import { checkOptions } from "../properties.ts";

describe("checkOptions", () => {
  it("lets a replay's options win over the caller's", () => {
    const before = process.env.VIBESTACK_FUZZ_OPTIONS;
    process.env.VIBESTACK_FUZZ_OPTIONS = JSON.stringify({ seed: 42, runs: 7 });
    try {
      const used = checkOptions({ seed: 1, runs: 3 });
      expect(used.seed).toBe(42);
      expect(used.runs).toBe(7);
    } finally {
      if (before === undefined) delete process.env.VIBESTACK_FUZZ_OPTIONS;
      else process.env.VIBESTACK_FUZZ_OPTIONS = before;
    }
  });
  it("keeps the caller's options without a replay setting", () => {
    const before = process.env.VIBESTACK_FUZZ_OPTIONS;
    delete process.env.VIBESTACK_FUZZ_OPTIONS;
    try {
      expect(checkOptions({ seed: 5 }).seed).toBe(5);
    } finally {
      if (before !== undefined) process.env.VIBESTACK_FUZZ_OPTIONS = before;
    }
  });
});
