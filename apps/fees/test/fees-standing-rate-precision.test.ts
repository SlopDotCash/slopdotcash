// spec/fees/submissionFeeStandingDeposits.md, "A standing deposit pays its row only as burned SLOP on the standing ledger"
import { describe, expect, it } from "vitest";
import { standingDepositAmount } from "../src/submissionFee/standingTerms.ts";

describe("standingDepositAmount rate precision", () => {
  it("does not truncate a rate fraction past eighteen decimals", () => {
    expect(standingDepositAmount("0.1000000000000000001")).toBe("2000000000000000000");
    expect(standingDepositAmount("0.0000000000000000001")).toBe("1000000000000000000");
  });

  it("keeps exact and ordinary rates unchanged", () => {
    expect(standingDepositAmount("0.1")).toBe("1000000000000000000");
    expect(standingDepositAmount("2.5")).toBe("25000000000000000000");
    expect(standingDepositAmount("0")).toBeUndefined();
    expect(standingDepositAmount("0.0000000000000000000")).toBeUndefined();
  });
});
