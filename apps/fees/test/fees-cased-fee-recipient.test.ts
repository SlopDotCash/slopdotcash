import { describe, expect, it } from "vitest";
import { earnedThrough, nativeFeeEarnings } from "../src/kernels/nativeLiability.ts";
describe("cased fee recipient", () => {
  it("a cased fee recipient still names the wallet it paid", () => {
    const wallet = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd";
    const entries = [{ kind: "direct", recipient: "0xABCDEFABCDEFABCDEFABCDEFABCDEFABCDEFABCD", amount: 5n, at: "2026-12-17T00:00:00.000Z" }] as const;
    expect(earnedThrough(entries, wallet, entries.length)).toBe(5n);
    expect(nativeFeeEarnings(entries, wallet)).toEqual({ amount: 5n, receipt: { kind: "first", at: "2026-12-17T00:00:00.000Z" }, hasDirectCredit: true });
    expect(earnedThrough(entries, "0x0000000000000000000000000000000000000001", entries.length)).toBe(0n);
  });
});
