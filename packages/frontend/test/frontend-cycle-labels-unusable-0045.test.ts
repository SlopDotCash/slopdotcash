// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { contributorStateLabel, cycleLifecycleLabel, cycleStateLabel, percentText } from "../src/screens/cycles/labels.ts";

describe("cycle labels recorded blank, padded or unusable", () => {
  it("resolves known states after trimming and names a blank or unknown one", () => {
    expect(contributorStateLabel(" paid " as never)).toBe("Paid");
    expect(contributorStateLabel("  " as never)).toBe("Unknown state");
    expect(cycleStateLabel(" payment-ready " as never)).toBe("Approved");
    expect(cycleStateLabel("" as never)).toBe("Unknown state");
    expect(cycleStateLabel(" custom " as never)).toBe("custom");
    expect(cycleLifecycleLabel({ state: " review " as never, approvedAt: null, reviewEndsAt: "2026-01-01T00:00:00Z" }, Date.parse("2026-01-02T00:00:00Z"))).toBe("Awaiting approval");
  });

  it("dashes an unusable share instead of printing it as a percent", () => {
    expect(percentText(Number.NaN)).toBe("—");
    expect(percentText(Number.POSITIVE_INFINITY)).toBe("—");
    expect(percentText(123450)).toBe("12.35%");
  });
});
