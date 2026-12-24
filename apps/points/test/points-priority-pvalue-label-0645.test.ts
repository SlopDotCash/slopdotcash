// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isContributorReadyLabel, workItemPriority } from "../src/kernels/scoring/selection.ts";

describe("p-values behind the priority namespace", () => {
  it("reads priority: p-values like the bare p-values", () => {
    expect(workItemPriority(["p0"])).toBe("urgent");
    expect(workItemPriority(["priority: p0"])).toBe("urgent");
    expect(workItemPriority(["priority: p1"])).toBe("high");
    expect(workItemPriority(["priority: p3"])).toBe("low");
    expect(workItemPriority(["priority: p4"])).toBe("low");
    expect(isContributorReadyLabel("priority: p1")).toBe(true);
    expect(isContributorReadyLabel("priority: p2")).toBe(true);
  });

  it("keeps other p-values at normal priority", () => {
    expect(workItemPriority(["priority: p2"])).toBe("normal");
    expect(workItemPriority(["priority: p5"])).toBe("normal");
    expect(workItemPriority(["priority: p10"])).toBe("normal");
    expect(isContributorReadyLabel("priority: p3")).toBe(false);
  });
});
