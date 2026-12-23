// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { transactionUrl } from "../src/kernels/explorers.ts";
describe("transaction network recording spelling", () => {
  it("links a padded network the same as an ordinary one", () => {
    expect(transactionUrl(" Base_Mainnet ", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("Base Mainnet", " 0xabc ")).toBe(transactionUrl("base-mainnet", "0xabc"));
    expect(transactionUrl(" Solana Devnet ", "sig")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
    expect(transactionUrl(" ETHEREUM_SEPOLIA ", "0xabc")).toBe("https://sepolia.etherscan.io/tx/0xabc");
  });
  it("still links an ordinary network as before", () => {
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("solana-mainnet", "sig")).toBe("https://explorer.solana.com/tx/sig");
    expect(transactionUrl("nowhere", "0xabc")).toBeUndefined();
    expect(transactionUrl("base-mainnet", " ")).toBeUndefined();
    expect(transactionUrl("base-mainnet", null)).toBeUndefined();
  });
});
