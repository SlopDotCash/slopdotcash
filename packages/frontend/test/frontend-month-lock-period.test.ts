// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { chainMonth, monthName, releaseDay, siteMonth } from "../src/wallets/owner/monthLockPeriods.ts";

describe("month lock periods", () => {
  it("keeps a period naming no month unreadable instead of throwing", () => {
    expect(siteMonth(Number.NaN)).toBe("");
    expect(siteMonth(202613)).toBe("");
    expect(monthName(Number.POSITIVE_INFINITY)).toBe("");
    expect(monthName(202600)).toBe("");
    expect(releaseDay(202612.5)).toBe("");
    expect(() => chainMonth("0000-01")).toThrow(RangeError);
    expect(siteMonth(202612)).toBe("2026-12");
    expect(monthName(202612)).toBe("December 2026");
    expect(chainMonth("2026-12")).toBe(202612);
  });
});
