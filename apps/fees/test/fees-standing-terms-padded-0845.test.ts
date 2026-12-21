// spec/fees/submissionFeeStandingDeposits.md, "A standing deposit pays its row only as burned SLOP on the standing ledger"
import { describe, expect, it } from "vitest";
import { STANDING_DEPOSIT_LEDGER, STANDING_DEPOSIT_NETWORK, chainOf, standingDepositDeployed } from "../src/submissionFee/standingTerms.ts";

describe("standing deposit terms", () => {
  it("reads padded terms as their values", () => {
    expect(chainOf(` ${STANDING_DEPOSIT_LEDGER} `)).toBe(STANDING_DEPOSIT_NETWORK);
    expect(chainOf(" base ")).toBe("base");
    expect(standingDepositDeployed(` 0x${"a".repeat(40)} `, 0)).toBe(true);
    expect(standingDepositDeployed(" 0x123 ", 0)).toBe(false);
  });
});
