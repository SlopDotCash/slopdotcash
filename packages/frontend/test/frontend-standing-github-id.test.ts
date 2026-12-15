// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { standingSubject } from "../src/screens/fee/record.ts";
const item = `0x${"ab".repeat(32)}`;
describe("standing github id", () => {
  it("a non-numeric id names no subject", () => {
    expect(standingSubject("octocat", item)).toBeUndefined();
    expect(standingSubject("0", item)).toBeUndefined();
    expect(standingSubject("-7", item)).toBeUndefined();
    expect(standingSubject(" 7", item)).toBeUndefined();
    expect(standingSubject("007", item)).toBeUndefined();
  });
  it("a numeric id still names its subject", () => {
    expect(standingSubject("12345", item)).toEqual({ kind: "StandingDeposit", githubId: "12345", item });
  });
});
