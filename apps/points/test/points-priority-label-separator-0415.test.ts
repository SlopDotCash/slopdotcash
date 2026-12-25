// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isContributorReadyLabel, workItemPriority } from "../src/kernels/scoring/selection.ts";

describe("priority labels", () => {
  it("reads a priority word behind a colon or slash with any spacing", () => {
    expect(workItemPriority(["priority: critical"])).toBe("urgent");
    expect(workItemPriority(["priority:critical"])).toBe("urgent");
    expect(workItemPriority(["priority/urgent"])).toBe("urgent");
    expect(workItemPriority(["priority:high"])).toBe("high");
    expect(workItemPriority(["priority / high"])).toBe("high");
    expect(workItemPriority(["priority:low"])).toBe("low");
    expect(isContributorReadyLabel("priority:high")).toBe(true);
    expect(isContributorReadyLabel("priority/high")).toBe(true);
    expect(isContributorReadyLabel("priority: high")).toBe(true);
    expect(isContributorReadyLabel("priority / high")).toBe(true);
    expect(isContributorReadyLabel("priority:  high")).toBe(true);
    expect(isContributorReadyLabel("priority : high")).toBe(true);
    expect(isContributorReadyLabel("priority: highest")).toBe(false);
  });

  it("keeps the existing spellings and non-matches", () => {
    expect(workItemPriority(["p0"])).toBe("urgent");
    expect(workItemPriority(["high priority"])).toBe("high");
    expect(workItemPriority(["priority: medium"])).toBe("normal");
    expect(workItemPriority(["priority"])).toBe("normal");
    expect(workItemPriority(["priority: highest"])).toBe("normal");
    expect(workItemPriority(["bug"])).toBe("normal");
  });
});
