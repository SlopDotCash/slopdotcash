// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { sameBatch } from "../src/screens/funding/vault/savedPlans.ts";
import type { EvmBatchPlan } from "../src/wallets/owner/ownerPlans.schema.ts";

const saved: EvmBatchPlan = {
  kind: "evmBatch",
  from: "0x00000000000000000000000000000000000000ab",
  chainId: "0x2105",
  calls: [{ to: "0x00000000000000000000000000000000000000cd", data: "0xabcdef", value: "0xabc" }],
  reference: "batch-1",
  transaction: "",
};

describe("sameBatch hex casing", () => {
  it("recognises the rebuilt batch when its addresses and hex use another case", () => {
    const expected: EvmBatchPlan = {
      ...saved,
      from: "0x00000000000000000000000000000000000000AB",
      calls: [{ to: "0x00000000000000000000000000000000000000CD", data: "0xABCDEF", value: "0xABC" }],
    };
    expect(sameBatch(saved, expected)).toBe(true);
  });

  it("still refuses a different call", () => {
    const expected: EvmBatchPlan = { ...saved, calls: [{ to: saved.calls[0]!.to, data: "0xabcdee", value: "0xabc" }] };
    expect(sameBatch(saved, expected)).toBe(false);
  });
});
