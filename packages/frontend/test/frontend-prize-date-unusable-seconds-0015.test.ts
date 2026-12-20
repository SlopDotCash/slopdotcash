// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { dateOf, missedText } from "../src/screens/prizes/text.ts";

describe("prize dateOf unusable seconds", () => {
  it("reads a dash instead of throwing", () => {
    expect(dateOf(Number.NaN)).toBe("—");
    expect(dateOf(Number.POSITIVE_INFINITY)).toBe("—");
    expect(dateOf(1e20)).toBe("—");
    expect(missedText(Number.NaN)).toContain("locked until —");
  });

  it("still formats a real instant", () => {
    expect(dateOf(0)).toContain("1970");
  });
});
