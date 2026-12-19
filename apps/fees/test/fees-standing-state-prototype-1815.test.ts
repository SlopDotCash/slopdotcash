// spec/fees/submissionFeeStandingDeposits.md, "A standing deposit pays its row only as burned SLOP on the standing ledger"
import { describe, expect, it } from "vitest";
import { standingResolveAction } from "../src/submissionFee/standingTerms.ts";

const deposit = (state: string) => ({
  depositId: 1,
  token: "0x0000000000000000000000000000000000000002",
  keptTo: "0x0000000000000000000000000000000000000003",
  finalizedAt: null,
  state,
  accepted: null,
});

const row = (outcome: string | null) => ({
  id: "row-1",
  item: "item-1",
  slopAmount: "1000",
  cancelledAt: null,
  paidNetwork: null,
  paidDepositId: null,
  outcome,
});

describe("standing resolve action", () => {
  it("treats a deposit state named like an Object member as unknown", () => {
    expect(standingResolveAction("base-mainnet", deposit("toString"), null)).toBeNull();
    expect(standingResolveAction("base-mainnet", deposit("constructor"), null)).toBeNull();
  });

  it("treats an item outcome named like an Object member as undecided", () => {
    expect(standingResolveAction("base-mainnet", deposit("open"), row("toString")))
      .toBe(standingResolveAction("base-mainnet", deposit("open"), row(null)));
  });
});
