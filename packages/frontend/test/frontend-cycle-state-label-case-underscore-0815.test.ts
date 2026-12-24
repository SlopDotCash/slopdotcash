import { describe, expect, it } from "vitest";
import { awaitingApproval, contributorStateLabel, cycleLifecycleLabel, cycleLifecyclePresentation, cycleStateLabel } from "../src/screens/cycles/labels.ts";

describe("cycle states in capitals or with underscores", () => {
  it("still names the label and tone of the state", () => {
    expect(cycleStateLabel("PAYMENT_READY" as never)).toBe("Approved");
    expect(cycleStateLabel("payment-ready")).toBe("Approved");
    expect(contributorStateLabel("Held_Below_Minimum" as never)).toBe("Held · below min");
    expect(contributorStateLabel("paid")).toBe("Paid");
    const review = { state: "Review" as never, approvedAt: null, reviewEndsAt: "2026-12-01T00:00:00.000Z" };
    const now = Date.parse("2026-12-02T00:00:00.000Z");
    expect(awaitingApproval(review, now)).toBe(true);
    expect(cycleLifecycleLabel(review, now)).toBe("Awaiting approval");
    expect(cycleLifecyclePresentation({ state: "PAID" as never, approvedAt: null, reviewEndsAt: null }, now)).toEqual({ tone: "Positive", icon: "Check", label: "Paid" });
    expect(cycleStateLabel("mystery" as never)).toBe("mystery");
  });
});
