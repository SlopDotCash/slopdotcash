// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";
describe("paying network recorded padded", () => {
  it("still pays on a network that pays", () => {
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays(" Base-Sepolia ")).toBe(true);
    expect(networkPays("\tsolana-devnet\n")).toBe(networkPays("solana-devnet"));
    expect(networkPays(" Base-Mainnet ")).toBe(networkPays("base-mainnet"));
  });
  it("still pays nothing on an unknown or blank network", () => {
    expect(networkPays(" nowhere ")).toBe(false);
    expect(networkPays("   ")).toBe(false);
  });
});
