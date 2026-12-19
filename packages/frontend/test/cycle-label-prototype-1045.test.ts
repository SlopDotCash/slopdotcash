// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { contributorStateLabel, cycleLifecycleLabel, cycleStateLabel } from "../src/screens/cycles/labels.ts";

describe("cycle state labels", () => {
  it("labels the known states as before", () => {
    expect(cycleStateLabel("paid")).toBe("Paid");
    expect(cycleStateLabel("review")).toBe("Under review");
    expect(contributorStateLabel("unclaimed")).toBe("Awaiting wallet");
    expect(contributorStateLabel("held-below-minimum")).toBe("Held \u00b7 below min");
  });

  it("does not resolve an unknown state through Object.prototype", () => {
    for (const state of ["toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(cycleStateLabel(state as never)).toBe(state);
      expect(contributorStateLabel(state as never)).toBe(state);
      expect(cycleLifecycleLabel({ state: state as never, approvedAt: null, reviewEndsAt: null }, 0)).toBe(state);
    }
  });
});
