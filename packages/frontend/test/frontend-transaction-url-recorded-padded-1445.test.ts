// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { transactionUrl } from "../src/kernels/explorers.ts";
describe("transaction url recording spelling", () => {
  it("links a padded network the same as an ordinary one", () => {
    expect(transactionUrl(" Base-Mainnet ", " 0xabc ")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("SOLANA_DEVNET", "abc")).toBe("https://explorer.solana.com/tx/abc?cluster=devnet");
    expect(transactionUrl("robinhood mainnet", "0xabc")).toBe("https://robinhoodchain.blockscout.com/tx/0xabc");
  });
  it("still links an ordinary network as before", () => {
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("solana-devnet", "abc")).toBe("https://explorer.solana.com/tx/abc?cluster=devnet");
    expect(transactionUrl("custom-net", "0xabc")).toBeUndefined();
    expect(transactionUrl("base-mainnet", "  ")).toBeUndefined();
  });
});
