// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { chainMonth, monthName, releaseDay, siteMonth } from "../src/wallets/owner/monthLockPeriods.ts";

describe("month lock periods", () => {
  it("round-trips an ordinary month", () => {
    expect(chainMonth("2026-12")).toBe(202612);
    expect(siteMonth(202612)).toBe("2026-12");
    expect(monthName(202612)).toBe("December 2026");
  });

  it("a month the chain form cannot hold is refused instead of collapsing", () => {
    expect(() => chainMonth("0999-01")).toThrow(RangeError);
    expect(() => chainMonth("0000-01")).toThrow(RangeError);
  });

  it("an invalid period names no month instead of throwing or printing it", () => {
    expect(siteMonth(202613)).toBe("");
    expect(monthName(202613)).toBe("");
    expect(releaseDay(202613)).toBe("");
    expect(siteMonth(Number.NaN)).toBe("");
  });
});
