// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";
describe("transaction network recorded padded", () => {
  it("still links to its own explorer", () => {
    expect(transactionUrl(" Base-Mainnet ", " 0xabc ")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("SOLANA-DEVNET", "sig")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
    expect(transactionUrl("\tethereum-sepolia\n", "0x1")).toBe("https://sepolia.etherscan.io/tx/0x1");
    expect(evmExplorerOrigin(" Base ")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("ROBINHOOD")).toBe("https://robinhoodchain.blockscout.com");
    expect(evmExplorerOrigin(" ethereum ")).toBe("https://etherscan.io");
  });
  it("still links an unknown network or a blank id nowhere", () => {
    expect(transactionUrl(" nowhere ", "0xabc")).toBeUndefined();
    expect(transactionUrl(" base-mainnet ", "   ")).toBeUndefined();
    expect(transactionUrl(" base-mainnet ", null)).toBeUndefined();
    expect(evmExplorerOrigin(" nowhere ")).toBe("https://etherscan.io");
  });
});
