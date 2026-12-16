import { Result, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { Penalty } from "../src/kernels/records/records.schema.ts";
const decode = Schema.decodeUnknownResult(Penalty);
const penalty = (reversedAt: string | null, reversal: string | null) => ({ category: "spam", debit: 3, reversedAt, reversal });
describe("penalty reversal pair", () => {
  it("a reversal time without a reason is no penalty record", () => {
    expect(Result.isSuccess(decode(penalty("2026-12-01T00:00:00.000Z", null)))).toBe(false);
    expect(Result.isSuccess(decode(penalty(null, "appeal_upheld")))).toBe(false);
  });
  it("a matched pair still reads", () => {
    expect(Result.isSuccess(decode(penalty(null, null)))).toBe(true);
    expect(Result.isSuccess(decode(penalty("2026-12-01T00:00:00.000Z", "appeal_upheld")))).toBe(true);
  });
});
