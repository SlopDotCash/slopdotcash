import { describe, expect, it } from "vitest";
import { programTermsOf } from "../src/program/manifest.ts";

describe("security program terms deployment spelling reading", () => {
  it("reads padded deployment fields as themselves", () => {
    const amount = { currency: "USDC", decimals: 6, network: "base" };
    expect(programTermsOf({ amount, settlement: { deployments: [{ network: "base-mainnet", vault: "0xabc", asset: "0xdef" }] } })?.deployments)
      .toEqual([{ network: "base-mainnet", vault: "0xabc", asset: "0xdef" }]);
    expect(programTermsOf({ amount, settlement: { deployments: [{ network: " base-mainnet ", vault: " 0xabc ", asset: " 0xdef " }] } })?.deployments)
      .toEqual([{ network: "base-mainnet", vault: "0xabc", asset: "0xdef" }]);
    expect(programTermsOf({ amount, settlement: { deployments: [{ network: 42, vault: "0xabc", asset: "0xdef" }] } })?.deployments)
      .toEqual([]);
    expect(programTermsOf({})).toBeUndefined();
  });
});
