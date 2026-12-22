// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin, transactionUrl } from "../src/kernels/explorers.ts";

describe("explorer recording spelling", () => {
  it("names a padded explorer network the same as an ordinary one", () => {
    expect(evmExplorerOrigin(" Base ")).toBe(evmExplorerOrigin("base"));
    expect(transactionUrl(" Solana-Devnet ", " abc ")).toBe(transactionUrl("solana-devnet", "abc"));
    expect(assetUrl({ kind: " Token " as never, network: " Solana " as never, address: " AbC123pump " }))
      .toBe(assetUrl({ kind: "token" as never, network: "solana", address: "AbC123pump" }));
    expect(assetUrl({ kind: " Native " as never, network: " Robinhood " as never, address: " " }))
      .toBe(assetUrl({ kind: "native" as never, network: "robinhood", address: "" }));
  });

  it("still names an ordinary explorer network as before", () => {
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("unknown-mainnet", "0xabc")).toBeUndefined();
    expect(transactionUrl("base-mainnet", "   ")).toBeUndefined();
    expect(evmExplorerOrigin("ethereum")).toBe("https://etherscan.io");
  });
});
