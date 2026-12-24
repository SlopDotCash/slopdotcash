// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isBlockedLabel } from "../src/kernels/scoring/selection.ts";

describe("blocked labels", () => {
  it("reads a bare proposal label as blocked like the namespaced one", () => {
    expect(isBlockedLabel("proposal")).toBe(true);
    expect(isBlockedLabel("status: proposal")).toBe(true);
    expect(isBlockedLabel("status/proposal")).toBe(true);
    expect(isBlockedLabel("blocked")).toBe(true);
  });

  it("keeps near-miss labels unblocked", () => {
    expect(isBlockedLabel("proposals")).toBe(false);
    expect(isBlockedLabel("proposal-ready")).toBe(false);
    expect(isBlockedLabel("bug")).toBe(false);
  });
});
