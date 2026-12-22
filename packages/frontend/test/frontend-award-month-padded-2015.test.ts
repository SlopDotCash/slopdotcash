// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { amountText, awardPresentation, commitmentKey, editableUnits, monthBounds, monthText, monthsBetween, shiftMonth } from "../src/screens/funding/awards/month.ts";

describe("award month recording spelling", () => {
  it("reads a padded period and state the same as ordinary ones", () => {
    expect(monthText(" 2026-12 ")).toBe("December 2026");
    expect(shiftMonth(" 2026-12 ", 1)).toBe("2027-01");
    expect(monthsBetween(" 2026-11 ", " 2026-12 ")).toEqual(["2026-11", "2026-12"]);
    expect(commitmentKey(" proj ", " 2026-12 ")).toBe(commitmentKey("proj", "2026-12"));
    expect(editableUnits(" 100 ", null)).toBe("100");
    expect(amountText(null)(" 100 ")).toBe("100 token base units");
    expect(awardPresentation(" Paid " as never)).toEqual(awardPresentation("paid"));
    const now = Date.UTC(2026, 11, 22);
    expect(monthBounds(" Eliza ", [" 2026-12 "], now, [{ cycleId: " 2026-10 " }] as never)).toEqual(monthBounds("eliza", ["2026-12"], now, [{ cycleId: "2026-10" }] as never));
  });

  it("still shows an unknown period as recorded", () => {
    expect(monthText(" soon ")).toBe("soon");
    expect(shiftMonth(" soon ", 1)).toBe("soon");
  });
});
