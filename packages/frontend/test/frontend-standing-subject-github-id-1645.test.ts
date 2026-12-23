// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { standingSubject } from "../src/screens/fee/record.ts";
const item = `0x${"a".repeat(64)}`;
describe("standing deposit subject GitHub id", () => {
  it("refuses an id no GitHub account has", () => {
    expect(standingSubject(" 123 ", item)).toBeUndefined();
    expect(standingSubject("00123", item)).toBeUndefined();
    expect(standingSubject("0", item)).toBeUndefined();
    expect(standingSubject("alice", item)).toBeUndefined();
    expect(standingSubject("", item)).toBeUndefined();
  });
  it("still names an ordinary subject as before", () => {
    expect(standingSubject("123", item)).toEqual({ kind: "StandingDeposit", githubId: "123", item });
  });
});
