// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { formatCycleMonth, paymentRowStatus } from "../src/screens/payouts/status.ts";

const payment = (overrides: Record<string, unknown>) =>
  ({
    deliveryState: "needs_wallet",
    state: "reserved",
    transactionId: null,
    walletAuthorization: "automatic-v1",
    vault: "0xabc",
    network: "base-mainnet",
    chain: "base",
    ...overrides,
  }) as never;

const wallets = [{ chain: "base", authorized: true, publicReuse: true }] as never;

describe("payment row recording spelling", () => {
  it("presents a padded automatic payment the same as an ordinary one", () => {
    const row = paymentRowStatus(
      payment({ deliveryState: " Needs_Wallet ", state: " Reserved ", walletAuthorization: " Automatic-V1 ", network: " Base-Mainnet ", chain: " Base " }),
      [{ chain: " Base ", authorized: true, publicReuse: true }] as never,
    );
    expect(row.statusTitle).toBeUndefined();
    expect(row.statusHref).toBeUndefined();
    expect(row).toEqual(paymentRowStatus(payment({}), wallets));
  });

  it("still asks for the chain wallet by name without automatic authorization", () => {
    const row = paymentRowStatus(payment({ deliveryState: " Needs_Wallet ", walletAuthorization: " manual ", chain: " Base " }), wallets);
    expect(row.statusTitle).toBe("Awaiting wallet: add or confirm your Base wallet");
    expect(row.statusHref).toBe("/account#wallets");
  });

  it("does not present a whitespace-only vault as automatic", () => {
    const row = paymentRowStatus(payment({ vault: "  " }), wallets);
    expect(row.statusTitle).toBe("Awaiting wallet: add or confirm your Base wallet");
    expect(row.statusHref).toBe("/account#wallets");
  });

  it("names a padded cycle month the same as an ordinary one", () => {
    expect(formatCycleMonth(" 2026-12 ")).toBe("December 2026");
    expect(formatCycleMonth("2026-12")).toBe("December 2026");
  });
});
