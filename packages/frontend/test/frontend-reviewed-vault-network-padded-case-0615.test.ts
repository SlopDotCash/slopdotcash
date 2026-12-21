// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { reviewedVaultOf } from "../src/wallets/owner/evmCalls.ts";

describe("reviewed vault network recording spelling", () => {
  it("finds the review for a padded or differently-cased network", () => {
    const ordinary = reviewedVaultOf("base-mainnet", "OrdinaryPurpose");
    expect(ordinary).toBeDefined();
    expect(reviewedVaultOf(" Base-Mainnet ", "OrdinaryPurpose")).toEqual(ordinary);
    expect(reviewedVaultOf("BASE-MAINNET", "OrdinaryPurpose")).toEqual(ordinary);
  });

  it("still finds no review for an unrecognized or blank network", () => {
    expect(reviewedVaultOf("nowhere", "OrdinaryPurpose")).toBeUndefined();
    expect(reviewedVaultOf("   ", "OrdinaryPurpose")).toBeUndefined();
  });
});
