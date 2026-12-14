// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { standingSubject } from "../src/screens/fee/record.ts";

const item = `0x${"a".repeat(64)}`;

describe("standing deposit subject", () => {
  it("refuses a subject naming no GitHub id", () => {
    expect(standingSubject("abc", item)).toBeUndefined();
    expect(standingSubject("0", item)).toBeUndefined();
    expect(standingSubject("9".repeat(21), item)).toBeUndefined();
    expect(standingSubject("123456789", item)).toEqual({ kind: "StandingDeposit", githubId: "123456789", item });
  });
});
