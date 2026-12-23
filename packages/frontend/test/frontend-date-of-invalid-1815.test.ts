// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { dateOf, lockText, windowText } from "../src/screens/prizes/text.ts";
describe("date of an invalid seconds value", () => {
  it("reads as an unknown date instead of throwing", () => {
    for (const seconds of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e20]) {
      expect(dateOf(seconds)).toBe("an unknown date");
    }
    expect(windowText({ windowEnd: Number.NaN } as never, 0)).toBe("Open until an unknown date");
    expect(lockText({ payoutDeadline: Number.NaN } as never)).toContain("Locked until an unknown date:");
  });
  it("still reads an ordinary deadline as before", () => {
    expect(dateOf(0)).toBe("Jan 1, 1970");
    expect(dateOf(86_400)).toBe("Jan 2, 1970");
  });
});
