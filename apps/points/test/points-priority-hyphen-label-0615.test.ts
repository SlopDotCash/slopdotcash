// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { workItemPriority } from "../src/kernels/scoring/selection.ts";

describe("hyphenated priority labels", () => {
  it("reads high-priority and low-priority like the spaced forms", () => {
    expect(workItemPriority(["high priority"])).toBe("high");
    expect(workItemPriority(["high-priority"])).toBe("high");
    expect(workItemPriority(["low priority"])).toBe("low");
    expect(workItemPriority(["low-priority"])).toBe("low");
    expect(workItemPriority(["low-priority", "high-priority"])).toBe("high");
  });

  it("keeps other labels at normal priority", () => {
    expect(workItemPriority([])).toBe("normal");
    expect(workItemPriority(["high-priorityy"])).toBe("normal");
    expect(workItemPriority(["priority"])).toBe("normal");
  });
});
