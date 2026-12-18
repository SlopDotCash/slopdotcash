// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { describe, expect, it } from "vitest";
import { depositAmountText } from "../src/client/reportDeposit.ts";

describe("depositAmountText whitespace", () => {
  it("reads a report deposit amount spelled with surrounding whitespace as the same amount", () => {
    expect(depositAmountText("  1500000000000000000\n")).toBe(depositAmountText("1500000000000000000"));
    expect(depositAmountText("  1500000000000000000\n")).not.toBe("0 SLOP");
    expect(depositAmountText("   ")).toBe("0 SLOP");
    expect(depositAmountText(" 12x ")).toBe("0 SLOP");
  });
});
