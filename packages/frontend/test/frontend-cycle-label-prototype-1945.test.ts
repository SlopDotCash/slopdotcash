// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { contributorStateLabel, cycleLifecycleLabel, cycleStateLabel, percentText, pointsText } from "../src/screens/cycles/labels.ts";

describe("cycle labels", () => {
  it("does not leak prototype members as state labels", () => {
    expect(contributorStateLabel("toString" as never)).toBe("toString");
    expect(cycleStateLabel("constructor" as never)).toBe("constructor");
    expect(cycleStateLabel("  " as never)).toBe("Unknown");
    expect(cycleStateLabel("paid")).toBe("Paid");
    expect(contributorStateLabel("approved")).toBe("Approved");
    expect(cycleLifecycleLabel({ state: "toString", approvedAt: null, reviewEndsAt: null } as never, 0)).toBe("toString");
  });

  it("reads impossible counts as a dash", () => {
    expect(percentText(Number.NaN)).toBe("—");
    expect(percentText(Number.POSITIVE_INFINITY)).toBe("—");
    expect(percentText(123456)).toBe("12.35%");
    expect(pointsText(Number.NaN)).toBe("—");
    expect(pointsText(-3)).toBe("—");
  });
});
