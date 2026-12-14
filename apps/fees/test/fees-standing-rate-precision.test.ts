// spec/fees/submissionFeeStandingDeposits.md, "A standing deposit pays its row only as burned SLOP on the standing ledger"
import { describe, expect, it } from "vitest";
import { standingDepositAmount } from "../src/submissionFee/standingTerms.ts";

describe("standingDepositAmount rate precision", () => {
  it("reads a positive rate below one scaled unit instead of refusing it", () => {
    expect(standingDepositAmount("0.0000000000000000001")).toBe("1000000000000000000");
    expect(standingDepositAmount("0.000000000000000001")).toBe("1000000000000000000");
  });

  it("keeps ordinary rates and refused spellings as they were", () => {
    expect(standingDepositAmount("80")).toBeDefined();
    expect(standingDepositAmount("80.0000000000000000000")).toBe(standingDepositAmount("80"));
    expect(standingDepositAmount("0")).toBeUndefined();
    expect(standingDepositAmount("1e2")).toBeUndefined();
    expect(standingDepositAmount(".5")).toBeUndefined();
    expect(standingDepositAmount("1.")).toBeUndefined();
  });
});
