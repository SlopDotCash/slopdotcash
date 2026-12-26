// spec/frontend/recordPages.md, "An archived pool that was never approved awaits the owner's close-out unless it committed nothing"
import { describe, expect, it } from "vitest";
import { reviewStillOpen } from "../src/screens/public/recordReview.ts";

const nowMs = Date.parse("2026-12-26T00:00:00.000Z");

describe("record review end day", () => {
  it("stays open for a review ending on a day that exists, leap day included", () => {
    expect(reviewStillOpen("2027-01-10T00:00:00.000Z", nowMs)).toBe(true);
    expect(reviewStillOpen("2024-02-29T00:00:00.000Z", Date.parse("2024-02-28T00:00:00.000Z"))).toBe(true);
    expect(reviewStillOpen("2026-12-10T00:00:00.000Z", nowMs)).toBe(false);
    expect(reviewStillOpen(null, nowMs)).toBe(false);
  });

  it("is not open for a review ending on a day that does not exist", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(reviewStillOpen(iso, nowMs)).toBe(false);
    }
  });
});
