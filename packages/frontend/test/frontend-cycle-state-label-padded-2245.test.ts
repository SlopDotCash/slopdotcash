// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { awaitingApproval, contributorStateLabel, cycleLifecyclePresentation, cycleStateLabel } from "../src/screens/cycles/labels.ts";

describe("cycle state recording spelling", () => {
  it("labels a padded state the same as an ordinary one", () => {
    expect(cycleStateLabel(" Paid " as never)).toBe("Paid");
    expect(contributorStateLabel(" APPROVED " as never)).toBe("Approved");
    expect(awaitingApproval({ state: " Review " as never, approvedAt: null, reviewEndsAt: "2026-12-01T00:00:00.000Z" }, Date.parse("2026-12-02T00:00:00.000Z"))).toBe(true);
    expect(cycleLifecyclePresentation({ state: " PAID " as never, approvedAt: null, reviewEndsAt: null }, 0)).toEqual({ tone: "Positive", icon: "Check", label: "Paid" });
  });

  it("still labels an ordinary state as before", () => {
    expect(cycleStateLabel("paid")).toBe("Paid");
    expect(contributorStateLabel("approved")).toBe("Approved");
    expect(cycleLifecyclePresentation({ state: "review", approvedAt: null, reviewEndsAt: null }, 0)).toEqual({ tone: "Notice", icon: "Dot", label: "Under review" });
  });
});
