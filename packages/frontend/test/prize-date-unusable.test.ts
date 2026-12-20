// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { dateOf, lockText, missedText } from "../src/screens/prizes/text.ts";

describe("prize date text", () => {
  it("names a usable instant as its UTC day", () => {
    expect(dateOf(0)).toBe("Jan 1, 1970");
    expect(dateOf(1_800_000_000)).toBe("Jan 15, 2027");
  });

  it("reads an unusable instant as a dash instead of throwing", () => {
    for (const seconds of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e20]) {
      expect(dateOf(seconds)).toBe("—");
    }
    expect(missedText(Number.NaN)).toContain("locked until —,");
    expect(lockText({ payoutDeadline: Number.NaN } as never)).toContain("Locked until —:");
  });
});
