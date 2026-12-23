// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { transactionUrl } from "../src/kernels/explorers.ts";
describe("transaction link recording spelling", () => {
  it("links a padded network the same as an ordinary one", () => {
    expect(transactionUrl(" Base-Mainnet ", "0xab")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl("SOLANA-DEVNET", "5sig")).toBe("https://explorer.solana.com/tx/5sig?cluster=devnet");
    expect(transactionUrl(" Ethereum ", " 0xab ")).toBe("https://etherscan.io/tx/0xab");
  });
  it("still links an ordinary network as before", () => {
    expect(transactionUrl("base-mainnet", "0xab")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl("solana-testnet", "5sig")).toBe("https://explorer.solana.com/tx/5sig?cluster=testnet");
    expect(transactionUrl("anvil", "0xab")).toBeUndefined();
    expect(transactionUrl("base-mainnet", "   ")).toBeUndefined();
    expect(transactionUrl("base-mainnet", null)).toBeUndefined();
  });
});
