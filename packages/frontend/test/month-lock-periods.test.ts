// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { chainMonth, monthName, siteMonth } from "../src/wallets/owner/monthLockPeriods.ts";

describe("month lock periods", () => {
  it("reads a chain month before the year 1000 back as its site month", () => {
    expect(siteMonth(chainMonth("0999-01"))).toBe("0999-01");
    expect(monthName(chainMonth("0999-01"))).toBe("January 999");
  });

  it("keeps current months unchanged", () => {
    expect(siteMonth(chainMonth("2026-12"))).toBe("2026-12");
    expect(monthName(202612)).toBe("December 2026");
  });
});
