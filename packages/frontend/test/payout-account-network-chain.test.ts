// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { accountValid } from "../src/flows/account/payouts.vibe";
import { payouts } from "../src/screens/payouts/fixtures.ts";

const account = { ...payouts, directTransfers: [] };

describe("payout account network and chain agreement", () => {
  it("accepts payments and awards whose chain is their network's chain", () => {
    expect(accountValid(account)).toBe(true);
  });

  it("refuses a payment whose chain is not its network's chain", () => {
    const payments = account.payments.map((payment, index) => (index === 0 ? { ...payment, chain: "solana" as const } : payment));
    expect(accountValid({ ...account, payments })).toBe(false);
  });

  it("refuses a monthly award whose chain is not its network's chain", () => {
    const monthlyAwards = account.monthlyAwards.map((award, index) =>
      index === 0 ? { ...award, network: "solana-mainnet" } : award,
    );
    expect(accountValid({ ...account, monthlyAwards })).toBe(false);
  });
});
