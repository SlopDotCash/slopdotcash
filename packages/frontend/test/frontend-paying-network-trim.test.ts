// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("networkPays whitespace", () => {
  it("reads a paying network spelled with surrounding whitespace", () => {
    expect(networkPays(" solana-devnet\t")).toBe(true);
    expect(networkPays("solana-devnet")).toBe(true);
  });
  it("still refuses an unknown or blank network", () => {
    expect(networkPays(" nowhere-mainnet ")).toBe(false);
    expect(networkPays("   ")).toBe(false);
  });
});
