// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { workItemPriority } from "../src/kernels/scoring/selection.ts";

describe("urgent and critical priority labels", () => {
  it("reads them as urgent like the bare urgent label", () => {
    expect(workItemPriority(["urgent"])).toBe("urgent");
    expect(workItemPriority(["urgent priority"])).toBe("urgent");
    expect(workItemPriority(["urgent-priority"])).toBe("urgent");
    expect(workItemPriority(["critical priority"])).toBe("urgent");
    expect(workItemPriority(["critical-priority"])).toBe("urgent");
    expect(workItemPriority(["priority: blocker"])).toBe("urgent");
  });

  it("keeps other labels at their priority", () => {
    expect(workItemPriority(["priority: normal"])).toBe("normal");
    expect(workItemPriority(["urgent-ish"])).toBe("normal");
    expect(workItemPriority(["critical-ish"])).toBe("normal");
    expect(workItemPriority(["high priority"])).toBe("high");
    expect(workItemPriority([])).toBe("normal");
  });
});
