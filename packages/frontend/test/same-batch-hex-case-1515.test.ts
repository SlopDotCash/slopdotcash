// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, test } from "vitest";
import { sameBatch } from "../src/screens/funding/vault/savedPlans.ts";
import type { EvmBatchPlan } from "../src/wallets/owner/ownerPlans.schema.ts";

const saved: EvmBatchPlan = {
  kind: "evmBatch",
  from: "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd",
  chainId: "0x2105",
  calls: [{ to: "0x1234567890abcdef1234567890abcdef12345678", data: "0xabcdef", value: "0x0" }],
  reference: "saved",
  transaction: "",
};

describe("sameBatch", () => {
  test("the same batch written in checksum and upper hex case is still the same batch", () => {
    const expected: EvmBatchPlan = {
      ...saved,
      from: "0xAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCd",
      chainId: "0X2105",
      calls: [{ to: "0x1234567890AbCdEf1234567890AbCdEf12345678", data: "0xABCDEF", value: "0X0" }],
    };
    expect(sameBatch(saved, expected)).toBe(true);
  });

  test("a different call is still a different batch", () => {
    const expected: EvmBatchPlan = { ...saved, calls: [{ ...saved.calls[0]!, value: "0x1" }] };
    expect(sameBatch(saved, expected)).toBe(false);
  });
});
