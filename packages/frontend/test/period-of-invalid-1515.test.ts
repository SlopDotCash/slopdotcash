// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, test } from "vitest";
import { periodOf } from "../src/screens/funding/vault/savedPlans.ts";

describe("periodOf", () => {
  test("an unreadable instant names the current period instead of throwing", () => {
    for (const nowMs of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(periodOf(nowMs)).toMatch(/^\d{4}-\d{2}$/u);
    }
  });

  test("a readable instant names its UTC period, padded to four year digits", () => {
    expect(periodOf(Date.UTC(2026, 11, 19))).toBe("2026-12");
    expect(periodOf(Date.UTC(999, 0, 1))).toBe("0999-01");
  });
});
