// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { awardPresentation, commitmentKey, monthText, monthsBetween, shiftMonth } from "../src/screens/funding/awards/month.ts";

describe("award month recording spelling", () => {
  it("shows a padded award month the same as an ordinary one", () => {
    expect(monthText(" 2026-12 ")).toBe(monthText("2026-12"));
    expect(monthText("2026-12")).toContain("December");
    expect(shiftMonth(" 2026-12 ", 1)).toBe("2027-01");
    expect(monthsBetween(" 2026-11 ", " 2027-01 ")).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(commitmentKey(" eliza ", " 2026-12 ")).toBe(commitmentKey("eliza", "2026-12"));
    expect(awardPresentation(" Paid " as never)).toEqual(awardPresentation("paid"));
    expect(awardPresentation("paid").label).toBe("Paid");
  });

  it("still shows an ordinary award month as before", () => {
    expect(shiftMonth("2026-12", -1)).toBe("2026-11");
    expect(awardPresentation("reserved").label).toBe("Reserved, not yet paid");
  });
});
