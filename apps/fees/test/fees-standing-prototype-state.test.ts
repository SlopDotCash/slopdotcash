// spec/fees/submissionFeeStandingDeposits.md, "A standing deposit pays its row only as burned SLOP on the standing ledger"
import { describe, expect, it } from "vitest";
import { standingResolveAction } from "../src/submissionFee/standingTerms.ts";

const deposit = {
  depositId: 1,
  token: "0x0000000000000000000000000000000000000000",
  keptTo: "0x0000000000000000000000000000000000000000",
  finalizedAt: "2026-12-15T00:00:00.000Z",
  accepted: 1,
};

describe("standingResolveAction stored names", () => {
  it("reads prototype-named states as unknown instead of inherited functions", () => {
    for (const state of ["constructor", "toString", "__proto__", "unknown"]) {
      expect(standingResolveAction("base", { ...deposit, state }, null)).toBeNull();
    }
  });

  it("does not treat a prototype-named stored outcome as a decided outcome", () => {
    const row = {
      id: "row-1",
      item: "item-1",
      slopAmount: "1",
      cancelledAt: null,
      paidNetwork: "base",
      paidDepositId: 1,
      outcome: "constructor",
    };
    for (const outcome of ["constructor", "toString", "__proto__"]) {
      expect(standingResolveAction("base", { ...deposit, state: "open" }, { ...row, outcome }))
        .toEqual(standingResolveAction("base", { ...deposit, state: "open" }, { ...row, outcome: null }));
    }
  });
});
