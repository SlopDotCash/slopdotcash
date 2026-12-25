// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isBlockedLabel } from "../src/kernels/scoring/selection.ts";

describe("blocked-by labels", () => {
  it("reads a blocked-by label naming its blocker as blocked", () => {
    expect(isBlockedLabel("blocked")).toBe(true);
    expect(isBlockedLabel("blocked-by: 123")).toBe(true);
    expect(isBlockedLabel("blocked by: api")).toBe(true);
    expect(isBlockedLabel("blocked-by")).toBe(true);
  });

  it("keeps malformed blocked-by forms unblocked", () => {
    expect(isBlockedLabel("blocked-by:")).toBe(false);
    expect(isBlockedLabel("blocked-by: two words")).toBe(false);
    expect(isBlockedLabel("unblocked-by: 123")).toBe(false);
  });
});
