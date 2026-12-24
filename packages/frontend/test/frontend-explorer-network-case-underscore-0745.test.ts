import { describe, expect, it } from "vitest";
import { evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("networks recorded in capitals or with underscores", () => {
  it("still links the network's own explorer", () => {
    expect(transactionUrl("Base-Mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("solana_devnet", "sig")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("polygon", "0xabc")).toBeUndefined();
    expect(evmExplorerOrigin("Base")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("robinhood")).toBe("https://robinhoodchain.blockscout.com");
    expect(evmExplorerOrigin("ethereum")).toBe("https://etherscan.io");
  });
});
