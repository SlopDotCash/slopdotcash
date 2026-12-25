// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { awaitingApproval, cycleLifecycleLabel } from "../src/screens/cycles/labels.ts";

const nowMs = Date.parse("2026-12-26T00:00:00.000Z");
const cycle = (reviewEndsAt: string) => ({ state: "review" as const, approvedAt: null, reviewEndsAt });

describe("cycle review end day", () => {
  it("awaits approval once a review end on a day that exists has passed, leap day included", () => {
    expect(awaitingApproval(cycle("2026-12-10T00:00:00.000Z"), nowMs)).toBe(true);
    expect(awaitingApproval(cycle("2024-02-29T00:00:00.000Z"), nowMs)).toBe(true);
    expect(awaitingApproval(cycle("2027-01-10T00:00:00.000Z"), nowMs)).toBe(false);
  });

  it("does not await approval on a review end dated a day that does not exist", () => {
    for (const reviewEndsAt of ["2026-02-30T00:00:00.000Z", "2026-04-31T00:00:00.000Z", "2026-02-29T00:00:00.000Z"]) {
      expect(awaitingApproval(cycle(reviewEndsAt), nowMs)).toBe(false);
      expect(cycleLifecycleLabel(cycle(reviewEndsAt), nowMs)).toBe("Under review");
    }
  });
});
