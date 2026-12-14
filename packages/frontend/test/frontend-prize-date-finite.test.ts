// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { cutText, dateOf } from "../src/screens/prizes/text.ts";

describe("prize text", () => {
  it("shows no date for non-finite seconds and no fractional cut", () => {
    expect(dateOf(Number.NaN)).toBe("");
    expect(dateOf(Number.POSITIVE_INFINITY)).toBe("");
    expect(dateOf(0)).not.toBe("");
    expect(cutText(2)).toContain("2 more accounts");
    expect(cutText(1.5)).toContain("0 more accounts");
  });
});
