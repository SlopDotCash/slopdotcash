// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { moneyReceived } from "../src/screens/profiles/profile.ts";

const vaultPayment = {
  id: "base-mainnet:0x0a:3",
  projectId: "slop",
  network: "base-mainnet",
  chain: "base" as const,
  contributionMonth: "2026-10",
  assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  assetDecimals: 6,
  netBase: "98000000",
  transactionId: "0x0a",
  indexedAt: "2026-11-02T00:00:00.000Z",
};

const received = (assetAddress: string) =>
  moneyReceived({ tier: "production", cycles: [], direct: [], vault: [{ ...vaultPayment, assetAddress }] });

describe("profile money received", () => {
  it("counts a 0X-prefixed spelling of the network stablecoin", () => {
    expect(received("0x833589fcd6edb6e08f4c7c32d4f71b54bda02913")).toBe(98_000_000n);
    expect(received("0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913")).toBe(98_000_000n);
    expect(received("0x833589fCD6EDB6E08f4c7C32D4f71b54bdA02913")).toBe(98_000_000n);
  });

  it("still leaves another asset uncounted", () => {
    expect(received("0X0000000000000000000000000000000000000001")).toBe(0n);
  });
});
