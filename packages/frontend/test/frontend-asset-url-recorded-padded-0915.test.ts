// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl, type ExplorerAsset } from "../src/kernels/explorers.ts";
const assetOf = (asset: { kind: string; network: string; address: string }): ExplorerAsset => asset as unknown as ExplorerAsset;
describe("asset recording spelling", () => {
  it("names a padded asset the same as an ordinary one", () => {
    expect(assetUrl(assetOf({ kind: " Native ", network: " Solana ", address: " So111 " }))).toBe("https://solscan.io/");
    expect(assetUrl(assetOf({ kind: "Token", network: "SOLANA", address: " Mintpump " }))).toBe("https://pump.fun/coin/Mintpump");
    expect(assetUrl(assetOf({ kind: " Native ", network: " Base ", address: " 0xabc " }))).toBe("https://basescan.org/");
    expect(assetUrl(assetOf({ kind: "token", network: "base", address: " 0xabc " }))).toBe("https://basescan.org/token/0xabc");
  });
  it("still names an ordinary asset as before", () => {
    expect(assetUrl({ kind: "native", network: "solana", address: "So111" })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "solana", address: "Mintpump" })).toBe("https://pump.fun/coin/Mintpump");
    expect(assetUrl({ kind: "token", network: "base", address: "0xabc" })).toBe("https://basescan.org/token/0xabc");
  });
});
