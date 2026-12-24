import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("a network or asset recorded in another spelling", () => {
  it("still links its transaction to its own explorer", () => {
    expect(transactionUrl("solana_mainnet", "Sig123")).toBe("https://explorer.solana.com/tx/Sig123");
    expect(transactionUrl("base_mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("Solana Devnet", "Sig123")).toBe("https://explorer.solana.com/tx/Sig123?cluster=devnet");
    expect(transactionUrl("solana-mainnet", "Sig123")).toBe("https://explorer.solana.com/tx/Sig123");
    expect(transactionUrl("mystery_net", "Sig123")).toBeUndefined();
  });
  it("still links its asset to its own explorer", () => {
    expect(assetUrl({ kind: "Native", network: "Solana", address: "Mint123" } as never)).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "SOLANA", address: "Mint123" } as never)).toBe("https://solscan.io/token/Mint123");
    expect(assetUrl({ kind: "native", network: "Base", address: "0xabc" } as never)).toBe("https://basescan.org/");
    expect(evmExplorerOrigin("Robinhood")).toBe(evmExplorerOrigin("robinhood"));
  });
});
