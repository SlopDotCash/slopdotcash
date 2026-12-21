// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";

describe("network label", () => {
  it("labels a network named with capitals or padding", () => {
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(networkLabel("SOLANA-DEVNET")).toBe("Solana Devnet (test)");
    expect(networkLabel("Robinhood-Testnet")).toBe("Robinhood Chain Testnet (test)");
  });

  it("still labels an ordinary network and leaves an unlisted one as recorded", () => {
    expect(networkLabel("base-mainnet")).toBe("Base");
    expect(networkLabel("anvil")).toBe("Local EVM test");
    expect(networkLabel("unlisted-network")).toBe("unlisted-network");
    expect(networkLabel("__proto__")).toBe("__proto__");
  });
});
