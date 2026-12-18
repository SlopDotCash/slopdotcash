// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import type { SecurityCase } from "../src/screens/security/cases/case.schema.ts";
import { paymentLabel } from "../src/screens/security/cases/labels.ts";

function directCase(confirmedTransactionIds: string[], remaining: number): SecurityCase {
  return {
    paymentRail: "direct",
    paymentState: "processing",
    award: null,
    settlement: {
      state: "awaiting-external-payment",
      confirmedTransactionIds,
      remainingTransfers: Array.from({ length: remaining }, (_, index) => ({
        recipient: `wallet-${index}`,
        amountBase: "1",
        role: "researcher",
      })),
    },
  } as unknown as SecurityCase;
}

describe("security case payment label", () => {
  it("counts each confirmed transaction once, however often it is recorded", () => {
    expect(paymentLabel(directCase(["tx-1", "tx-1", " tx-1 "], 1))).toBe("1/2 paid");
    expect(paymentLabel(directCase(["tx-1", "tx-2"], 1))).toBe("2/3 paid");
  });

  it("does not count a blank confirmed transaction id as paid", () => {
    expect(paymentLabel(directCase(["", "  "], 1))).toBe("Ready");
    expect(paymentLabel(directCase(["tx-1", ""], 1))).toBe("1/2 paid");
  });
});
