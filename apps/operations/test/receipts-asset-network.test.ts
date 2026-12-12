// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { assetOf } from "../src/release/record/receipts.ts";

const zero = "0x0000000000000000000000000000000000000000";
const token = "0x1111111111111111111111111111111111111111";

describe("receipt asset network", () => {
  it("does not label another network's native coin with the reward symbol", () => {
    const project = { rewardAsset: { network: "ethereum", address: zero, symbol: "ETH" } };
    expect(assetOf(project, "base-mainnet", zero)).toBeNull();
    expect(assetOf(project, "ethereum", zero)).toEqual({ symbol: "ETH", stable: false });
  });

  it("does not label the same token address on another network", () => {
    const project = { rewardAsset: { network: "base", address: token, symbol: "TOK" } };
    expect(assetOf(project, "ethereum", token)).toBeNull();
    expect(assetOf(project, "base-mainnet", token)).toEqual({ symbol: "TOK", stable: false });
  });

  it("keeps the symbol when the record names this network in another spelling", () => {
    for (const named of ["", "base-mainnet", "Base", " base "]) {
      const project = { rewardAsset: { network: named, address: token, symbol: "TOK" } };
      expect(assetOf(project, "base-mainnet", token)).toEqual({ symbol: "TOK", stable: false });
    }
  });

  it("keeps the address-only match for a legacy record without a network", () => {
    const project = { rewardAsset: { address: token, symbol: "TOK" } };
    expect(assetOf(project, "base-mainnet", token)).toEqual({ symbol: "TOK", stable: false });
  });
});
