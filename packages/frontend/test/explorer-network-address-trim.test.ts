// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("explorer links", () => {
  it("a network or address with surrounding space or capitals still links to its explorer", () => {
    expect(transactionUrl(" Base-Mainnet ", "0xab")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl("SOLANA-DEVNET", "5sig")).toBe("https://explorer.solana.com/tx/5sig?cluster=devnet");
    expect(evmExplorerOrigin(" Robinhood ")).toBe("https://robinhoodchain.blockscout.com");
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
    expect(transactionUrl(" anvil ", "0xab")).toBeUndefined();
  });
});
