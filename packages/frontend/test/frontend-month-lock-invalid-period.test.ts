// spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"
import { describe, expect, it } from "vitest";
import { monthName, releaseDay } from "../src/wallets/owner/monthLockPeriods.ts";

describe("naming a locked month", () => {
  it('shows a period that is not a real month as written instead of throwing (spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault\'s current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it")', () => {
    expect(monthName(202612)).toBe("December 2026");
    expect(monthName(202613)).toBe("2026-13");
    expect(monthName(202600)).toBe("2026-00");
    expect(releaseDay(202612)).toBe("February 4, 2027");
    expect(releaseDay(202613)).toBe("—");
    expect(releaseDay(202600)).toBe("—");
  });
});
