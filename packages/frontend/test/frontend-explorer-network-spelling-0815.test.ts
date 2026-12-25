// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("explorer network spelling", () => {
  it("reads the network name however it is cased or padded", () => {
    expect(evmExplorerOrigin("Base")).toBe("https://basescan.org");
    expect(evmExplorerOrigin(" robinhood ")).toBe("https://robinhoodchain.blockscout.com");
    expect(transactionUrl("Base-Mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl(" solana-devnet ", "sig")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
    expect(assetUrl({ kind: "token", network: "Solana" as never, address: "mint" }))
      .toBe("https://solscan.io/token/mint");
  });

  it("keeps unknown networks and empty ids as they were", () => {
    expect(evmExplorerOrigin("ethereum")).toBe("https://etherscan.io");
    expect(transactionUrl("unknown-net", "0xabc")).toBeUndefined();
    expect(transactionUrl("base-mainnet", "  ")).toBeUndefined();
  });
});
