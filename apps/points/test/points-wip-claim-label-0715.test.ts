// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isIssueClaimLabel } from "../src/kernels/scoring/selection.ts";

describe("wip claim labels", () => {
  it("reads wip and work-in-progress as a claim", () => {
    expect(isIssueClaimLabel("wip")).toBe(true);
    expect(isIssueClaimLabel("work-in-progress")).toBe(true);
    expect(isIssueClaimLabel("work in progress")).toBe(true);
    expect(isIssueClaimLabel("status: wip")).toBe(true);
    expect(isIssueClaimLabel("status: work-in-progress")).toBe(true);
  });

  it("keeps lookalike labels unclaimed", () => {
    expect(isIssueClaimLabel("wiping")).toBe(false);
    expect(isIssueClaimLabel("work-in-progress-ish")).toBe(false);
    expect(isIssueClaimLabel("status: idle")).toBe(false);
  });
});
