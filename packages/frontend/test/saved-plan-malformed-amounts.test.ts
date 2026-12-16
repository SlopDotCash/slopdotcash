// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { savedSetting, transferCandidates } from "../src/screens/funding/vault/savedPlans.ts";
import type { OwnerPlan } from "../src/wallets/owner/ownerPlans.schema.ts";

const address = `0x${"11".repeat(20)}`;
const call = (value: string): OwnerPlan =>
  ({ kind: "evmCall", from: address, chainId: "0x1", to: address, data: "0x", value }) as unknown as OwnerPlan;

describe("saved plan amounts", () => {
  it('recovers no transfer from a saved call whose value is not a hex quantity (spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission")', () => {
    expect(transferCandidates(call("not-a-number"))).toEqual([]);
    expect(transferCandidates(call("1.5"))).toEqual([]);
    expect(transferCandidates(call(""))).toEqual([]);
    expect(transferCandidates(call("0x10")).map((candidate) => candidate.gross)).toEqual([16n, 16n, 16n, 0n]);
  });

  it("recovers no setting from a saved cap that is not whole base units", () => {
    const setting = (cap: string): OwnerPlan => ({ kind: "evmSetting", from: address, cap, enabled: true }) as unknown as OwnerPlan;
    expect(savedSetting(setting("1.5"))).toBeUndefined();
    expect(savedSetting(setting("0x10"))).toBeUndefined();
    expect(savedSetting(setting("100"))).toEqual({ cap: 100n, enabled: true });
  });
});
