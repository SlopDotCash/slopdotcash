// spec/points/scoringPolicy.md, "A valid ratification takes precedence and a later assessment cannot replace it"
import { describe, expect, it } from "vitest";
import { validReason } from "../src/kernels/scoring/ratification.ts";

describe("ratification reasons", () => {
  it("refuses a reason that is only whitespace", () => {
    expect(validReason(" ".repeat(12))).toBe(false);
    expect(validReason("\n\t ".repeat(6))).toBe(false);
    expect(validReason("  short  ")).toBe(false);
  });

  it("keeps a real reason, padded or not", () => {
    expect(validReason("the change is sound")).toBe(true);
    expect(validReason("  the change is sound  ")).toBe(true);
    expect(validReason("x".repeat(4097))).toBe(false);
  });
});
