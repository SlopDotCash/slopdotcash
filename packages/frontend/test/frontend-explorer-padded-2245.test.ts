// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl, transactionUrl } from "../src/kernels/explorers.ts";
describe("transaction network or asset address recorded padded", () => {
  it("still links to its explorer", () => {
    expect(transactionUrl(" base-mainnet ", "0xab")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl("\tsolana-devnet\n", " 5sig ")).toBe("https://explorer.solana.com/tx/5sig?cluster=devnet");
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
  });
  it("still refuses an unknown network or blank id and reads an ordinary record as before", () => {
    expect(transactionUrl("base-mainnet", "0xab")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl(" anvil ", "0xab")).toBeUndefined();
    expect(transactionUrl(" toString ", "0xab")).toBeUndefined();
    expect(transactionUrl(" base-mainnet ", "   ")).toBeUndefined();
    expect(transactionUrl("base-mainnet", null)).toBeUndefined();
    expect(assetUrl({ kind: "token", network: "solana", address: "a/b pump" })).toBe("https://pump.fun/coin/a%2Fb%20pump");
    expect(assetUrl({ kind: "native", network: "solana", address: " 11111111111111111111111111111111 " })).toBe("https://solscan.io/");
  });
});
