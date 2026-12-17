// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { chainMonth } from "../src/wallets/owner/monthLockPeriods.ts";

describe("chainMonth whitespace", () => {
  it("reads a vault month spelled with surrounding whitespace as the same month", () => {
    expect(chainMonth("  2026-12\n")).toBe(202612);
    expect(chainMonth("2026-12")).toBe(202612);
    expect(() => chainMonth(" 2026-13 ")).toThrow(RangeError);
    expect(() => chainMonth("   ")).toThrow(RangeError);
  });
});
