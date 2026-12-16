// spec/frontend/directBountyPrompt.md, "Storage keeps the other leg and never grants settlement authority"
import { Result, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { DirectTransaction } from "../src/wallets/bounty/records.schema.ts";
const decode = Schema.decodeUnknownResult(DirectTransaction);
const tx = (value: string) => ({ from: "a", to: "b", value, data: "0x", chainId: "0x1", nonce: "0" });
describe("direct transaction value quantity", () => {
  it("a value naming no quantity is no direct transaction", () => {
    expect(Result.isSuccess(decode(tx("soon")))).toBe(false);
    expect(Result.isSuccess(decode(tx("-1")))).toBe(false);
    expect(Result.isSuccess(decode(tx("1.5")))).toBe(false);
  });
  it("a quantity value still reads", () => {
    expect(Result.isSuccess(decode(tx("0")))).toBe(true);
    expect(Result.isSuccess(decode(tx("0x10")))).toBe(true);
  });
});
