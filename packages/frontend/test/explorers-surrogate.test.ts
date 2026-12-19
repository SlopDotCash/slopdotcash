// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl, transactionUrl } from "../src/kernels/explorers.ts";

describe("explorer links", () => {
  it("a lone surrogate in a transaction id or address links instead of throwing", () => {
    expect(transactionUrl("base-mainnet", "tx\uD800")).toBe("https://basescan.org/tx/tx%EF%BF%BD");
    expect(assetUrl({ kind: "token", network: "base", address: "0x\uD800" })).toBe(
      "https://basescan.org/token/0x%EF%BF%BD",
    );
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
  });
});
