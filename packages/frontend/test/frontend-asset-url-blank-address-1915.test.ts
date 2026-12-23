// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";
describe("asset url blank address", () => {
  it("links the explorer home for a blank token address and trims a padded one", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: "" })).toBe("https://etherscan.io/");
    expect(assetUrl({ kind: "token", network: "base", address: "   " })).toBe("https://basescan.org/");
    expect(assetUrl({ kind: "token", network: "solana", address: "  " })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
  });
  it("still links an ordinary asset as before", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: "0xabc" })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "native", network: "solana", address: "11111111111111111111111111111111" })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "native", network: "robinhood", address: "0x0000000000000000000000000000000000000000" })).toBe("https://robinhoodchain.blockscout.com/");
  });
});
