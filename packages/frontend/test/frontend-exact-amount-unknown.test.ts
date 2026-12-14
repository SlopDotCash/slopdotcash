// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { exactAmount } from "../src/screens/payouts/PayoutAmount.tsx";

describe("exact amount", () => {
  it("shows unknown for a base or decimals value no amount can carry", () => {
    expect(exactAmount("1.5", 6)).toBe("unknown");
    expect(exactAmount("-1", 6)).toBe("unknown");
    expect(exactAmount("", 6)).toBe("unknown");
    expect(exactAmount("01", 6)).toBe("unknown");
    expect(exactAmount("1500000", Number.NaN)).toBe("unknown");
    expect(exactAmount("1500000", Number.POSITIVE_INFINITY)).toBe("unknown");
    expect(exactAmount("1500000", 37)).toBe("unknown");
    expect(exactAmount("1500000", 6)).toBe("1.5");
  });
});
