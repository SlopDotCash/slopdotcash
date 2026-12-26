// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { awaitingApproval } from "../src/screens/cycles/labels.ts";

const cycle = (reviewEndsAt: string) => ({ state: "review" as const, approvedAt: null, reviewEndsAt });
const nowMs = Date.parse("2027-06-01T00:00:00.000Z");

describe("cycle review end day", () => {
  it("awaits approval after a review end on a day that exists, leap day included", () => {
    expect(awaitingApproval(cycle("2027-01-10T00:00:00.000Z"), nowMs)).toBe(true);
    expect(awaitingApproval(cycle("2024-02-29T00:00:00.000Z"), nowMs)).toBe(true);
    expect(awaitingApproval(cycle("2027-07-10T00:00:00.000Z"), nowMs)).toBe(false);
  });

  it("does not await approval on a review end dated a day that does not exist", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) expect(awaitingApproval(cycle(iso), nowMs)).toBe(false);
  });
});
