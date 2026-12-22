// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { awardStatus, formatCycleMonth, paymentFacts, paymentRowStatus, paymentStatus } from "../src/screens/payouts/status.ts";

const payment = (pad: (value: string) => string) => ({
  deliveryState: pad("paid"), state: pad("paid"), transactionId: pad("0xtx"),
  walletAuthorization: pad("automatic-v1"), vault: pad("0xvault"), network: pad("base-mainnet"), chain: pad("base"),
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;
const wallets = [{ chain: " Base ", authorized: true, publicReuse: true }] as never;

describe("payment recording spelling", () => {
  it("reads a padded paid payment the same as an ordinary one", () => {
    expect(paymentFacts(payment(padded))).toEqual(paymentFacts(payment(plain)));
    expect(paymentFacts(payment(plain)).exactFinality).toBe(true);
    expect(paymentStatus(payment(padded))).toEqual(paymentStatus(payment(plain)));
    expect(paymentFacts({ deliveryState: " Held ", state: "reserved", transactionId: null } as never).held).toBe(true);
    expect(paymentFacts({ deliveryState: " Needs_Wallet ", state: "reserved", transactionId: null } as never).wallet).toBe(false);
  });

  it("keeps the wallet claim, award title and month under padded recording", () => {
    const awaiting = (pad: (value: string) => string) => ({ ...payment(pad), deliveryState: pad("needs_wallet"), state: pad("reserved") }) as never;
    expect(paymentRowStatus(awaiting(padded), wallets)).toEqual(paymentRowStatus(awaiting(plain), [{ chain: "base", authorized: true, publicReuse: true }] as never));
    const noClaim = { ...awaiting(padded), vault: "   " } as never;
    expect(paymentRowStatus(noClaim, wallets).statusTitle).toBe("Awaiting wallet: add or confirm your Base wallet");
    expect(awardStatus({ state: " Underfunded " } as never)).toEqual(awardStatus({ state: "underfunded" } as never));
    expect(awardStatus({ state: "underfunded" } as never).title).toBe("Approved, underfunded");
    expect(awardStatus({ state: " Weird " } as never).title).toBe("Weird");
    expect(formatCycleMonth(" 2026-12 ")).toBe("December 2026");
  });
});
