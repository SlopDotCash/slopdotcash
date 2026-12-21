// spec/slopbot/submissionFeeGate.md, "A paid fee runs the held review, and Slopbot sets only a due outcome on a paid row"
import { describe, expect, it } from "vitest";
import { unitsText } from "../src/fee/comments.ts";

describe("fee units reading", () => {
  it("keeps the sign of a negative amount on the whole figure", () => {
    expect(unitsText("-150", 2)).toBe("-1.5");
    expect(unitsText("-5", 2)).toBe("-0.05");
    expect(unitsText("-100", 2)).toBe("-1");
    expect(unitsText("150", 2)).toBe("1.5");
    expect(unitsText("0", 2)).toBe("0");
  });
});
