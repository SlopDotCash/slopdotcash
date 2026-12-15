// spec/fees/submissionFeeStandingDeposits.md, "A standing deposit pays its row only as burned SLOP on the standing ledger"
import { describe, expect, it } from "vitest";
import { standingDepositAmount } from "../src/submissionFee/standingTerms.ts";

describe("standing rate precision", () => {
  it("keeps a rate past eighteen decimals", () => {
    expect(standingDepositAmount("0.0000000000000000001")).toBeDefined();
    expect(standingDepositAmount("1.0000000000000000001")).toBe(standingDepositAmount("1.000000000000000001"));
  });
  it("still prices a plain rate and refuses zero", () => {
    expect(standingDepositAmount("2")).toBeDefined();
    expect(standingDepositAmount("0")).toBeUndefined();
    expect(standingDepositAmount("0.0000000000000000000")).toBeUndefined();
  });
});
