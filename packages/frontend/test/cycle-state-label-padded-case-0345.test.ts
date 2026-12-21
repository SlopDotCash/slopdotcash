// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { awaitingApproval, contributorStateLabel, cycleLifecyclePresentation, cycleStateLabel } from "../src/screens/cycles/labels.ts";

const reviewEndsAt = "2026-12-01T00:00:00Z";
const nowMs = Date.parse("2026-12-02T00:00:00Z");

describe("cycle state recording spelling", () => {
  it("reads a padded cycle the same as an ordinary one", () => {
    expect(cycleStateLabel(" Paid " as never)).toBe("Paid");
    expect(cycleStateLabel("paid")).toBe("Paid");
    expect(contributorStateLabel(" HELD-BELOW-MINIMUM " as never)).toBe("Held · below min");
    expect(awaitingApproval({ state: " Review ", approvedAt: null, reviewEndsAt } as never, nowMs)).toBe(true);
    expect(cycleLifecyclePresentation({ state: " Paid ", approvedAt: null, reviewEndsAt } as never, nowMs)).toEqual({ tone: "Positive", icon: "Check", label: "Paid" });
  });

  it("keeps an unknown state as itself and a live review unapproved only after it ends", () => {
    expect(cycleStateLabel(" Mystery-State " as never)).toBe("Mystery-State");
    expect(awaitingApproval({ state: "review", approvedAt: null, reviewEndsAt } as never, Date.parse("2026-11-30T00:00:00Z"))).toBe(false);
  });
});
