// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { monthName, releaseDay, siteMonth } from "../src/wallets/owner/monthLockPeriods.ts";

describe("lock month naming", () => {
  it("names a real chain month and its release day", () => {
    expect(siteMonth(202612)).toBe("2026-12");
    expect(monthName(202612)).toBe("December 2026");
    expect(releaseDay(202612)).toBe("February 4, 2027");
  });

  it("reads a period outside the calendar as a dash instead of throwing", () => {
    for (const period of [202613, 202600, 20261, Number.NaN]) {
      expect(siteMonth(period)).toBe("—");
      expect(monthName(period)).toBe("—");
      expect(releaseDay(period)).toBe("—");
    }
  });
});
