// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { monthName, releaseDay, siteMonth } from "../src/wallets/owner/monthLockPeriods.ts";

describe("month lock period names", () => {
  it("names a real chain month as before", () => {
    expect(siteMonth(202612)).toBe("2026-12");
    expect(monthName(202612)).toBe("December 2026");
    expect(releaseDay(202612)).toBe("February 4, 2027");
  });

  it("reads a period that is not a calendar month as a dash instead of throwing", () => {
    expect(siteMonth(202613)).toBe("—");
    expect(monthName(202613)).toBe("—");
    expect(releaseDay(202613)).toBe("—");
    expect(monthName(202600)).toBe("—");
    expect(monthName(0)).toBe("—");
  });
});
