// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";
describe("asset recorded padded", () => {
  it("still links to its own explorer page", () => {
    expect(assetUrl({ kind: " Token ", network: " Solana ", address: " Abcpump " } as never)).toBe("https://pump.fun/coin/Abcpump");
    expect(assetUrl({ kind: "token", network: "SOLANA", address: " EPjFWdd5 " } as never)).toBe("https://solscan.io/token/EPjFWdd5");
    expect(assetUrl({ kind: " Native ", network: " Solana ", address: " 111 " } as never)).toBe("https://solscan.io/");
    expect(assetUrl({ kind: " Token ", network: " Base ", address: " 0xabc " } as never)).toBe("https://basescan.org/token/0xabc");
    expect(assetUrl({ kind: "native", network: "robinhood", address: "0x0" })).toBe("https://robinhoodchain.blockscout.com/");
  });
  it("still falls back to Ethereum for an unknown EVM network", () => {
    expect(assetUrl({ kind: " Token ", network: " Nowhere ", address: " 0xabc " } as never)).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "ethereum", address: "a/b" })).toBe("https://etherscan.io/token/a%2Fb");
  });
});
