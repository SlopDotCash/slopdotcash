// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { monthName, releaseDay, siteMonth } from "../src/wallets/owner/monthLockPeriods.ts";

describe("month lock period names", () => {
  it("a period that is not a chain month names no month or release day", () => {
    expect(siteMonth(202612)).toBe("2026-12");
    expect(monthName(202612)).toBe("December 2026");
    expect(siteMonth(202613)).toBe("");
    expect(monthName(202613)).toBe("");
    expect(monthName(202600)).toBe("");
    expect(monthName(Number.NaN)).toBe("");
    expect(releaseDay(202613)).toBe("");
  });
});
