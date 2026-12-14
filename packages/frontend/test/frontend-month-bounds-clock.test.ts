// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { monthBounds } from "../src/screens/funding/awards/month.ts";

describe("month bounds clock", () => {
  it("keeps month bounds readable when the clock names no instant", () => {
    for (const nowMs of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e20]) {
      const bounds = monthBounds("slopdotcash", [], nowMs);
      expect(bounds.last).toBe(bounds.first);
      expect(bounds.start).toBe(bounds.first);
    }
    const finite = monthBounds("slopdotcash", [], Date.parse("2026-12-14T00:00:00Z"));
    expect(finite.last >= finite.first).toBe(true);
  });
});
