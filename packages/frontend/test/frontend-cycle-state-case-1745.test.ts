// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { awaitingApproval, contributorStateLabel, cycleLifecyclePresentation } from "../src/screens/cycles/labels.ts";

describe("cycle states", () => {
  it("reads a cycle state recorded in another case as its state", () => {
    expect(cycleLifecyclePresentation({ state: " Paid ", approvedAt: null, reviewEndsAt: null } as never, 0)).toEqual({
      tone: "Positive",
      icon: "Check",
      label: "Paid",
    });
    expect(contributorStateLabel("HELD" as never)).toBe("Held");
    expect(awaitingApproval({ state: " Review ", approvedAt: null, reviewEndsAt: "2026-12-01T00:00:00.000Z" } as never, Date.parse("2026-12-02T00:00:00.000Z"))).toBe(true);
  });
});
