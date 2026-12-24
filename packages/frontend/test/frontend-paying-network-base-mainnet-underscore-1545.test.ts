import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("a paying network recorded with underscores", () => {
  it("still reads as paying exactly as the hyphen spelling", () => {
    expect(networkPays("base_sepolia")).toBe(true);
    expect(networkPays("Base Sepolia")).toBe(true);
    expect(networkPays("base_mainnet")).toBe(networkPays("base-mainnet"));
    expect(networkPays("solana_devnet")).toBe(networkPays("solana-devnet"));
    expect(networkPays("base-sepolia")).toBe(true);
  });
  it("still reads an unknown network as not paying", () => {
    expect(networkPays("nowhere_mainnet")).toBe(false);
    expect(networkPays("")).toBe(false);
  });
});
