// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { awaitingApproval, contributorStateLabel, cycleLifecycleLabel, cycleLifecyclePresentation, cycleStateLabel } from "../src/screens/cycles/labels.ts";

const cycle = (state: string, approvedAt: string | null = "2026-12-01T00:00:00Z", reviewEndsAt: string | null = "2026-12-02T00:00:00Z") =>
  ({ state, approvedAt, reviewEndsAt }) as never;
const now = Date.parse("2026-12-03T00:00:00Z");

describe("cycle state recording spelling", () => {
  it("labels a padded or capitalised state the same as an ordinary one", () => {
    expect(contributorStateLabel(" Paid " as never)).toBe("Paid");
    expect(contributorStateLabel(" HELD-BELOW-MINIMUM " as never)).toBe("Held · below min");
    expect(cycleStateLabel(" Payment-Ready " as never)).toBe("Approved");
    expect(cycleStateLabel(" Weird " as never)).toBe("Weird");
    expect(cycleStateLabel(" constructor " as never)).toBe("constructor");
    expect(cycleLifecycleLabel(cycle(" Paid "), now)).toBe("Paid");
  });

  it("tones and awaits approval by the recorded state, not its spelling", () => {
    expect(cycleLifecyclePresentation(cycle(" Paid "), now)).toEqual(cycleLifecyclePresentation(cycle("paid"), now));
    expect(cycleLifecyclePresentation(cycle("paid"), now).tone).toBe("Positive");
    expect(cycleLifecyclePresentation(cycle(" Wound-Up "), now).tone).toBe("Caution");
    expect(cycleLifecyclePresentation(cycle(" Closed-No-Awards "), now).tone).toBe("Neutral");
    expect(awaitingApproval(cycle(" Review ", "   ", " 2026-12-02T00:00:00Z "), now)).toBe(true);
    expect(awaitingApproval(cycle("review", null, "2026-12-02T00:00:00Z"), now)).toBe(true);
    expect(awaitingApproval(cycle("review", "2026-12-01T00:00:00Z"), now)).toBe(false);
  });
});
