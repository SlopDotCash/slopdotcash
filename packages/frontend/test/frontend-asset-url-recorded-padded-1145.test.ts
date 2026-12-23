// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { assetUrl, type ExplorerAsset } from "../src/kernels/explorers.ts";
const urlOf = (kind: string, network: string, address: string) =>
  assetUrl({ kind, network, address } as unknown as ExplorerAsset);
describe("asset recording spelling", () => {
  it("links a padded asset the same as an ordinary one", () => {
    expect(urlOf(" Native ", " Solana ", "11111111111111111111111111111111")).toBe("https://solscan.io/");
    expect(urlOf("token", "SOLANA", " xyzpump ")).toBe("https://pump.fun/coin/xyzpump");
    expect(urlOf(" Token ", " Base ", " 0xabc ")).toBe("https://basescan.org/token/0xabc");
    expect(urlOf(" Native ", " Robinhood ", "0x0000000000000000000000000000000000000000")).toBe(
      "https://robinhoodchain.blockscout.com/",
    );
  });
  it("still links an ordinary asset as before", () => {
    expect(urlOf("native", "solana", "11111111111111111111111111111111")).toBe("https://solscan.io/");
    expect(urlOf("token", "solana", "abc")).toBe("https://solscan.io/token/abc");
    expect(urlOf("token", "base", "0xabc")).toBe("https://basescan.org/token/0xabc");
    expect(urlOf("native", "ethereum", "0x0000000000000000000000000000000000000000")).toBe("https://etherscan.io/");
  });
});
