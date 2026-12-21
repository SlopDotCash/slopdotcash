// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin } from "../src/kernels/explorers.ts";

describe("asset explorer network spelling", () => {
  it("links a capitalised or padded network to its own explorer", () => {
    expect(evmExplorerOrigin(" Base ")).toBe("https://basescan.org");
    expect(assetUrl({ kind: "token", network: "Base" as never, address: " 0xabc " })).toBe("https://basescan.org/token/0xabc");
    expect(assetUrl({ kind: "token", network: "Solana" as never, address: " Mintpump " })).toBe("https://pump.fun/coin/Mintpump");
  });

  it("still links ordinary networks as before", () => {
    expect(assetUrl({ kind: "native", network: "ethereum", address: "" })).toBe("https://etherscan.io/");
    expect(assetUrl({ kind: "token", network: "solana", address: "Mint111" })).toBe("https://solscan.io/token/Mint111");
  });
});
