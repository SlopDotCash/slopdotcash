// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { monthName, releaseDay } from "../src/wallets/owner/monthLockPeriods.ts";

describe("lock month names", () => {
  it(`a period that is not a chain month names nothing instead of throwing (spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it")`, () => {
    expect(monthName(202612)).toBe("December 2026");
    expect(releaseDay(202612)).toBe("February 4, 2027");
    for (const period of [202613, 202600, 20261, Number.NaN]) {
      expect(monthName(period)).toBe("");
      expect(releaseDay(period)).toBe("");
    }
  });
});
