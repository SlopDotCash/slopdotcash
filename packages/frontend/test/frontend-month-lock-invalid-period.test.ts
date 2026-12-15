// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { chainMonth, isChainMonth, monthName, releaseDay } from "../src/wallets/owner/monthLockPeriods.ts";

describe("month lock period display", () => {
  it("reads an unreadable lock month as a dash instead of throwing", () => {
    expect(monthName(202613)).toBe("—");
    expect(monthName(202600)).toBe("—");
    expect(monthName(20261)).toBe("—");
    expect(monthName(Number.NaN)).toBe("—");
    expect(releaseDay(202613)).toBe("—");
    expect(releaseDay(202600)).toBe("—");
  });

  it("keeps naming a real lock month and its release day", () => {
    expect(monthName(202612)).toBe("December 2026");
    expect(releaseDay(202612)).toBe("February 4, 2027");
  });

  it("refuses a site month the chain encoding cannot name back", () => {
    expect(() => chainMonth("0999-12")).toThrow(RangeError);
    expect(() => chainMonth("0000-01")).toThrow(RangeError);
    expect(isChainMonth(chainMonth("1000-01"))).toBe(true);
    expect(chainMonth("2026-12")).toBe(202612);
  });
});
