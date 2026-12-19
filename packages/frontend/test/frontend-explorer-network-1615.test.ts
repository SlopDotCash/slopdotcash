// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("explorer links", () => {
  it("a network in another case or padded still links to its own explorer", () => {
    expect(transactionUrl(" Base-Mainnet ", "0xab")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl("SOLANA-DEVNET", "5sig")).toBe("https://explorer.solana.com/tx/5sig?cluster=devnet");
    expect(evmExplorerOrigin(" BASE ")).toBe("https://basescan.org");
    expect(transactionUrl("anvil", "0xab")).toBeUndefined();
  });

  it("a padded asset address links to the trimmed address", () => {
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
  });
});
