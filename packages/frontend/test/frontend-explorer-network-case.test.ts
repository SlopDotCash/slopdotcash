// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("frontend explorer links", () => {
  it("a network named in another case still finds its explorer", () => {
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("Base-Mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("SOLANA-DEVNET", "sig")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
    expect(evmExplorerOrigin("BASE")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("Robinhood")).toBe("https://robinhoodchain.blockscout.com");
    expect(transactionUrl("nowhere", "0xabc")).toBeUndefined();
    expect(evmExplorerOrigin(" Base ")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("\tRobinhood\n")).toBe("https://robinhoodchain.blockscout.com");
    expect(transactionUrl(" base-mainnet ", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl(" SOLANA-DEVNET ", "sig")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
    expect(transactionUrl(" nowhere ", "0xabc")).toBeUndefined();
  });
});
