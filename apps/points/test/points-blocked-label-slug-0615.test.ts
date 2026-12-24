// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isBlockedLabel } from "../src/kernels/scoring/selection.ts";

describe("blocked labels carrying a reason", () => {
  it("reads a blocked word with a slug reason as blocked", () => {
    expect(isBlockedLabel("blocked")).toBe(true);
    expect(isBlockedLabel("blocked: wip")).toBe(true);
    expect(isBlockedLabel("do-not-merge: ci")).toBe(true);
    expect(isBlockedLabel("needs-human: review")).toBe(true);
  });

  it("keeps malformed reasons unmatched", () => {
    expect(isBlockedLabel("blocked:")).toBe(false);
    expect(isBlockedLabel("blocked: -wip")).toBe(false);
    expect(isBlockedLabel("blocked: two words")).toBe(false);
    expect(isBlockedLabel("unblocked: wip")).toBe(false);
  });
});
