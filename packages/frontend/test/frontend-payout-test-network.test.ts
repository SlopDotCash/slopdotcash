// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { testNetwork } from "../src/screens/payouts/PayoutRow.tsx";
describe("payout test network", () => {
  it("a network name merely containing test is not a test network", () => {
    expect(testNetwork("latest")).toBe(false);
    expect(testNetwork("testnet-foo")).toBe(false);
  });
  it("known networks keep their reading", () => {
    expect(testNetwork("base-sepolia")).toBe(true);
    expect(testNetwork("solana-devnet")).toBe(true);
    expect(testNetwork("base-mainnet")).toBe(false);
    expect(testNetwork("solana-mainnet")).toBe(false);
  });
});
