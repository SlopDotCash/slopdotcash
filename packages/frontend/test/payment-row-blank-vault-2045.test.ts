// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { paymentRowStatus } from "../src/screens/payouts/status.ts";

const payment = (vault: string) =>
  ({
    deliveryState: "needs_wallet",
    state: "reserved",
    transactionId: null,
    walletAuthorization: "automatic-v1",
    vault,
    network: "base-mainnet",
    chain: "base",
  }) as never;

const wallets = [{ chain: "base", authorized: true, publicReuse: true }] as never;

describe("payment row vault", () => {
  it("asks for a wallet when the vault is only whitespace", () => {
    const row = paymentRowStatus(payment("   "), wallets);
    expect(row.statusTitle).toBe("Awaiting wallet: add or confirm your Base wallet");
    expect(row.statusHref).toBe("/account#wallets");
  });

  it("still presents a payment with a real vault as automatic", () => {
    const row = paymentRowStatus(payment("0xabc"), wallets);
    expect(row.statusTitle).toBeUndefined();
    expect(row.statusHref).toBeUndefined();
  });
});
