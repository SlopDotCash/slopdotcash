// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("explorer network recording spelling", () => {
  it("names a padded explorer network the same as an ordinary one", () => {
    expect(evmExplorerOrigin(" Base ")).toBe("https://basescan.org");
    expect(transactionUrl(" Base-Mainnet ", " 0xabc ")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl(" Solana-Devnet ", "sig")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
    expect(assetUrl({ kind: " Native ", network: " Solana ", address: " x " } as never)).toBe("https://solscan.io/");
    expect(assetUrl({ kind: " Token ", network: " Base ", address: " 0xabc " } as never)).toBe("https://basescan.org/token/0xabc");
  });

  it("still names an ordinary explorer network as before", () => {
    expect(evmExplorerOrigin("ethereum")).toBe("https://etherscan.io");
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("not-a-network", "0xabc")).toBeUndefined();
    expect(assetUrl({ kind: "native", network: "base", address: "0xabc" })).toBe("https://basescan.org/");
  });
});
