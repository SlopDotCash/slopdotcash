// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { contributorStateLabel, cycleLifecycleLabel, cycleStateLabel } from "../src/screens/cycles/labels.ts";

describe("cycle state labels", () => {
  it("labels a known state as before", () => {
    expect(cycleStateLabel("paid")).toBe("Paid");
    expect(contributorStateLabel("held")).toBe("Held");
  });

  it("reads an unknown stored state as a dash, not through Object.prototype", () => {
    const unknownCycle = "constructor" as Parameters<typeof cycleStateLabel>[0];
    const unknownContributor = "toString" as Parameters<typeof contributorStateLabel>[0];
    expect(cycleStateLabel(unknownCycle)).toBe("—");
    expect(contributorStateLabel(unknownContributor)).toBe("—");
    expect(cycleLifecycleLabel({ state: unknownCycle, approvedAt: null, reviewEndsAt: null }, 0)).toBe("—");
  });
});
