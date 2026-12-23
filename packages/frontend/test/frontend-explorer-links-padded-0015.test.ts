// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";
describe("explorer link recorded padded", () => {
  it("still points at its own chain and asset", () => {
    expect(evmExplorerOrigin(" Base ")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("ROBINHOOD")).toBe("https://robinhoodchain.blockscout.com");
    expect(transactionUrl(" Base-Mainnet ", " 0xabc ")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl(" Solana-Devnet ", "sig")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
    expect(assetUrl({ kind: "token", network: "base", address: " 0xabc " })).toBe("https://basescan.org/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: " xyzpump " })).toBe("https://pump.fun/coin/xyzpump");
    expect(assetUrl({ kind: "token", network: " Base " as "base", address: "0xabc" })).toBe("https://basescan.org/token/0xabc");
  });
  it("reads an ordinary recording as before and still names nothing unknown", () => {
    expect(evmExplorerOrigin("base")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("ethereum")).toBe("https://etherscan.io");
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl(" nowhere ", "0xabc")).toBeUndefined();
    expect(transactionUrl("base-mainnet", "   ")).toBeUndefined();
    expect(assetUrl({ kind: "native", network: "solana", address: "" })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "solana", address: "abc" })).toBe("https://solscan.io/token/abc");
  });
});
