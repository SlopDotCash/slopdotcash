// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { exactAmount } from "../src/screens/payouts/PayoutAmount.tsx";

describe("payout exact amount", () => {
  it("shows a dash for an unreadable amount instead of throwing or reading hex", () => {
    expect(exactAmount("1500000", 6)).toBe("1.5");
    expect(exactAmount(" 1500000 ", 6)).toBe("1.5");
    expect(exactAmount("0", 6)).toBe("0");
    expect(exactAmount("", 6)).toBe("—");
    expect(exactAmount("not-a-number", 6)).toBe("—");
    expect(exactAmount("-5", 6)).toBe("—");
    expect(exactAmount("1.5", 6)).toBe("—");
    expect(exactAmount("0x10", 0)).toBe("—");
    expect(exactAmount("1", 37)).toBe("—");
    expect(exactAmount("1", 1.5)).toBe("—");
  });
});
