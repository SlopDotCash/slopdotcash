// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { planOf } from "../src/wallets/owner/ownerPlans.schema.ts";

const plan = (expectedRevision: string) =>
  `{"kind":"vaultCreation","network":"base-mainnet","claimId":"c1","automatic":false,"payoutPolicy":"ordinary","expectedRevision":${expectedRevision},"owner":"0x1111111111111111111111111111111111111111","asset":"0x2222222222222222222222222222222222222222","capDisplay":"1"}`;

describe("saved vault creation plan", () => {
  it("refuses a revision that is not a positive whole number", () => {
    expect(planOf(plan("1e999"))).toBeUndefined();
    expect(planOf(plan("1.5"))).toBeUndefined();
    expect(planOf(plan("-1"))).toBeUndefined();
    expect(planOf(plan("0"))).toBeUndefined();
    expect(planOf(plan("3"))?.kind).toBe("vaultCreation");
  });
});
