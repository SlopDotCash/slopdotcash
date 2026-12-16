import { describe, expect, it } from "vitest";
import { currentCheckMemo, invalidateCheckInputs, withCheckMemo } from "../../installed.ts";

describe("invalidateCheckInputs", () => {
  it("invalidating check inputs also forgets the cached evaluator", () => {
    withCheckMemo(() => {
      const memo = currentCheckMemo()!;
      memo.evaluators.set("/repo", { id: "old", unchanged: () => true });
      memo.evaluators.set("/other", { id: "keep", unchanged: () => true });
      invalidateCheckInputs("/repo");
      expect(memo.evaluators.has("/repo")).toBe(false);
      expect(memo.evaluators.has("/other")).toBe(true);
      invalidateCheckInputs();
      expect(memo.evaluators.size).toBe(0);
    });
  });
});
