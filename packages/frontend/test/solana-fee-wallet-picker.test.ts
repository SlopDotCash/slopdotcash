// spec/frontend/wallets.md, "A Solana wallet qualifies only with a solana chain, connect and sign-message features"
import { describe, expect, it } from "vitest";
import { solanaFeeOffers } from "../src/screens/fee/solanaFeeOffers.ts";
import type { WalletOffer } from "../src/wallets/core/discovery.vibe";

const offer = (id: number, family: WalletOffer["family"], solanaFunding: boolean): WalletOffer => ({
  id,
  name: `wallet-${id}`,
  icon: undefined,
  family,
  solanaFunding,
  solanaBinding: solanaFunding,
});

describe("solana fee wallet picker", () => {
  it("offers only solana wallets that can sign and send (spec/frontend/wallets.md, \"A Solana wallet qualifies only with a solana chain, connect and sign-message features\")", () => {
    expect(solanaFeeOffers([offer(1, "solana", false), offer(2, "solana", true), offer(3, "evm", false)]).map((entry) => entry.id)).toEqual([2]);
  });
});
