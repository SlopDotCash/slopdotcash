import { describe, expect, it } from "vitest";
import { contributorStateLabel, cycleLifecycleLabel, cycleStateLabel } from "../src/screens/cycles/labels.ts";

describe("cycle and contributor state labels", () => {
  it("labels each named state", () => {
    expect(cycleStateLabel("paid")).toBe("Paid");
    expect(contributorStateLabel("held-below-minimum")).toBe("Held \u00b7 below min");
  });

  it("labels an unknown state Unknown instead of blank", () => {
    expect(cycleStateLabel("mystery" as never)).toBe("Unknown");
    expect(contributorStateLabel("mystery" as never)).toBe("Unknown");
    expect(cycleLifecycleLabel({ state: "mystery" as never, approvedAt: null, reviewEndsAt: null }, 0)).toBe("Unknown");
  });

  it("does not resolve a state through Object.prototype", () => {
    expect(cycleStateLabel("toString" as never)).toBe("Unknown");
    expect(contributorStateLabel("constructor" as never)).toBe("Unknown");
  });
});
