// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { monthName, siteMonth } from "../src/wallets/owner/monthLockPeriods.ts";

describe("site month", () => {
  it("reads a chain month as its site month", () => {
    expect(siteMonth(202612)).toBe("2026-12");
    expect(siteMonth(202701)).toBe("2027-01");
    expect(monthName(202612)).toBe("December 2026");
  });

  it("refuses a period that is not a year and a month", () => {
    expect(() => siteMonth(202600)).toThrowError(RangeError);
    expect(() => siteMonth(202613)).toThrowError(RangeError);
    expect(() => siteMonth(20261)).toThrowError(RangeError);
    expect(() => siteMonth(Number.NaN)).toThrowError(RangeError);
    expect(() => monthName(202613)).toThrowError("Invalid month");
  });
});
