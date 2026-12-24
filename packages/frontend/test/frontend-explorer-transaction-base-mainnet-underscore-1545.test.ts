import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("a transaction recorded with underscores", () => {
  it("still links the explorer for its network", () => {
    expect(transactionUrl("base_mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("Solana Devnet", "sig1")).toBe("https://explorer.solana.com/tx/sig1?cluster=devnet");
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("nowhere_mainnet", "0xabc")).toBeUndefined();
    expect(evmExplorerOrigin("Base")).toBe("https://basescan.org");
    expect(evmExplorerOrigin(" robinhood ")).toBe("https://robinhoodchain.blockscout.com");
    expect(evmExplorerOrigin("ethereum")).toBe("https://etherscan.io");
  });
  it("still links an asset recorded in another case", () => {
    expect(assetUrl({ kind: "Native", network: "Solana", address: "Mint1" } as never)).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "Base", address: "0xabc" } as never)).toBe("https://basescan.org/token/0xabc");
  });
});
