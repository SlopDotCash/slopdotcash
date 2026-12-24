// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isBlockedLabel } from "../src/kernels/scoring/selection.ts";

describe("blocked labels", () => {
  it("reads do-not-merge behind a status namespace like the bare label", () => {
    expect(isBlockedLabel("do-not-merge")).toBe(true);
    expect(isBlockedLabel("status: do-not-merge")).toBe(true);
    expect(isBlockedLabel("status/do-not-merge")).toBe(true);
    expect(isBlockedLabel("status: blocked")).toBe(true);
  });

  it("keeps non-blocking status labels unblocked", () => {
    expect(isBlockedLabel("status: ready")).toBe(false);
    expect(isBlockedLabel("do-not-merge-yet")).toBe(false);
    expect(isBlockedLabel("status: do-not-merge-yet")).toBe(false);
  });
});
