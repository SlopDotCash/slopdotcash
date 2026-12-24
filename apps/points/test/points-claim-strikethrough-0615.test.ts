// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("claim lines wrapped in strikethrough", () => {
  it("reads a claim inside a strikethrough pair", () => {
    expect(hasClaimLine("~~claiming: alice~~", false)).toBe(true);
    expect(hasClaimLine("~~claiming review: alice~~", true)).toBe(true);
    expect(hasClaimLine("claiming: alice", false)).toBe(true);
  });

  it("keeps single tildes and non-claims unclaimed", () => {
    expect(hasClaimLine("~claiming: alice~", false)).toBe(false);
    expect(hasClaimLine("~~not claiming: alice~~", false)).toBe(false);
    expect(hasClaimLine("~~claiming:~~", false)).toBe(false);
  });
});
