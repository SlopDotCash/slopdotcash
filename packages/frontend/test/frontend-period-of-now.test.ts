// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { periodOf } from "../src/screens/funding/vault/savedPlans.ts";

describe("saved plan period", () => {
  it("names no period for a clock outside the calendar", () => {
    expect(periodOf(Date.parse("2026-12-14T00:00:00Z"))).toBe("2026-12");
    expect(periodOf(Number.NaN)).toBe("");
    expect(periodOf(Number.POSITIVE_INFINITY)).toBe("");
    expect(periodOf(Number.NEGATIVE_INFINITY)).toBe("");
    expect(periodOf(Date.parse("10000-01-01T00:00:00Z"))).toBe("");
    expect(periodOf(1e20)).toBe("");
    expect(periodOf(-1e20)).toBe("");
  });
});
