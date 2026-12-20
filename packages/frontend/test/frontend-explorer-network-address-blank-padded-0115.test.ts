// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("explorer network or address recorded blank or padded", () => {
  it("links a padded or differently-cased network to its own explorer", () => {
    expect(evmExplorerOrigin(" Base ")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("ROBINHOOD")).toBe("https://robinhoodchain.blockscout.com");
    expect(transactionUrl(" solana-devnet ", " abc ")).toBe("https://explorer.solana.com/tx/abc?cluster=devnet");
    expect(transactionUrl(" Base-Mainnet ", "0xabc")).toBe("https://basescan.org/tx/0xabc");
  });

  it("trims the address and sends a blank one to the explorer itself", () => {
    expect(assetUrl({ kind: "token", network: "solana", address: " Coinpump " } as never)).toBe("https://pump.fun/coin/Coinpump");
    expect(assetUrl({ kind: "token", network: "base", address: " 0xabc " } as never)).toBe("https://basescan.org/token/0xabc");
    expect(assetUrl({ kind: "token", network: "base", address: "  " } as never)).toBe("https://basescan.org/");
    expect(assetUrl({ kind: "token", network: "solana", address: "" } as never)).toBe("https://solscan.io/");
  });
});
