// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { batchPlan, callPlan, samePlannedCall } from "../src/wallets/owner/evmCalls.ts";
import { planOf, planText } from "../src/wallets/owner/ownerPlans.schema.ts";

const from = `0x${"AB".repeat(20)}`;
const call = { to: `0x${"CD".repeat(20)}`, data: "0xABcd", value: "0xAB" };

describe("owner plan hex casing", () => {
  it("lowercases the call value like every other hex field, so the saved plan reads back (spec/settlement/ownerTransactions.md, \"The pending request is saved before the wallet call and recovered without resubmission\")", () => {
    const plan = callPlan(from, 8453n, call);
    expect(plan.value).toBe("0xab");
    expect(planOf(planText(plan))).toEqual(plan);
    expect(samePlannedCall(plan, from, 8453n, call)).toBe(true);
  });

  it("lowercases each batch call value, so the saved batch reads back (spec/settlement/ownerTransactions.md, \"The pending request is saved before the wallet call and recovered without resubmission\")", () => {
    const plan = batchPlan(from, 8453n, [call]);
    expect(plan.calls[0]?.value).toBe("0xab");
    expect(planOf(planText(plan))).toEqual(plan);
  });
});
