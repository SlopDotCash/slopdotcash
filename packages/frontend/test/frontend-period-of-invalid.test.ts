// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { periodOf } from "../src/screens/funding/vault/savedPlans.ts";
describe("period of invalid", () => {
  it("an unreadable instant names the epoch period", () => {
    expect(periodOf(Number.NaN)).toBe("1970-01");
    expect(periodOf(Number.POSITIVE_INFINITY)).toBe("1970-01");
  });
  it("a real instant still names its month", () => {
    expect(periodOf(Date.UTC(2026, 11, 16))).toBe("2026-12");
    expect(periodOf(0)).toBe("1970-01");
  });
});
