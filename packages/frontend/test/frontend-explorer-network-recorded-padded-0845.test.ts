// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("explorer network recording spelling", () => {
  it("names a padded explorer network the same as an ordinary one", () => {
    expect(transactionUrl(" Base_Mainnet ", "0xab")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl("SOLANA DEVNET", "5sig")).toBe("https://explorer.solana.com/tx/5sig?cluster=devnet");
    expect(evmExplorerOrigin(" Base ")).toBe("https://basescan.org");
  });

  it("still names an ordinary explorer network as before", () => {
    expect(transactionUrl("base-mainnet", "0xab")).toBe("https://basescan.org/tx/0xab");
    expect(evmExplorerOrigin("robinhood")).toBe("https://robinhoodchain.blockscout.com");
    expect(transactionUrl("anvil", "0xab")).toBeUndefined();
    expect(transactionUrl("", "0xab")).toBeUndefined();
  });
});
