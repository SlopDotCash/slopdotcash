// spec/fees/submissionFeeStandingDeposits.md, "A standing deposit pays its row only as burned SLOP on the standing ledger"
import { describe, expect, it } from "vitest";
import { standingDepositDeployed } from "../src/submissionFee/standingTerms.ts";

describe("standingDepositDeployed", () => {
  it("does not read the zero address as a deployed standing-deposit contract", () => {
    expect(standingDepositDeployed("0x0000000000000000000000000000000000000000", 0)).toBe(false);
  });

  it("keeps an ordinary contract address deployed", () => {
    expect(standingDepositDeployed("0x0000000000000000000000000000000000000001", 0)).toBe(true);
    expect(standingDepositDeployed(null, 0)).toBe(false);
    expect(standingDepositDeployed("0x0000000000000000000000000000000000000001", -1)).toBe(false);
  });
});
