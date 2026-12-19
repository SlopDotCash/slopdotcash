// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("assetUrl blank addresses", () => {
  it("links to the explorer home instead of a token page with no address", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: "" })).toBe("https://etherscan.io/");
    expect(assetUrl({ kind: "token", network: "base", address: "   " })).toBe("https://basescan.org/");
    expect(assetUrl({ kind: "token", network: "solana", address: " " })).toBe("https://solscan.io/");
  });

  it("trims a padded address before linking, like transactionUrl does", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: " mintpump " })).toBe("https://pump.fun/coin/mintpump");
  });
});
