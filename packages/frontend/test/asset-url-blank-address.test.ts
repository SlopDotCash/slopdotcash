// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("asset explorer url", () => {
  it("links a recorded token to its token page and a native asset to the explorer", () => {
    expect(assetUrl({ kind: "token", network: "base", address: "0xabc" })).toBe("https://basescan.org/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: "Mint111" })).toBe("https://solscan.io/token/Mint111");
    expect(assetUrl({ kind: "native", network: "base", address: "" })).toBe("https://basescan.org/");
  });

  it("links a token with no recorded address to the explorer instead of an empty token page", () => {
    expect(assetUrl({ kind: "token", network: "base", address: "" })).toBe("https://basescan.org/");
    expect(assetUrl({ kind: "stablecoin", network: "robinhood", address: "  " })).toBe("https://robinhoodchain.blockscout.com/");
    expect(assetUrl({ kind: "token", network: "solana", address: "" })).toBe("https://solscan.io/");
  });
});
