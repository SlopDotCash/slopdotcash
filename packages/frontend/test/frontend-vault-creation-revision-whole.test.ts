// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { planOf } from "../src/wallets/owner/ownerPlans.schema.ts";
const plan = (expectedRevision: number) => JSON.stringify({ kind: "vaultCreation", network: "base-mainnet", claimId: "claim", automatic: false, payoutPolicy: "ordinary", expectedRevision, owner: "owner", asset: "asset", capDisplay: "1" });
describe("vault creation revision whole", () => {
  it("a fractional or negative expected revision is no plan", () => {
    expect(planOf(plan(1.5))).toBeUndefined();
    expect(planOf(plan(-1))).toBeUndefined();
  });
  it("a whole expected revision still reads", () => {
    expect(planOf(plan(0))?.kind).toBe("vaultCreation");
    expect(planOf(plan(2))?.kind).toBe("vaultCreation");
  });
});
