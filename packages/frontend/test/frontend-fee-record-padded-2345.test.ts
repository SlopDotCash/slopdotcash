// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { feeRatesOf, feeRoute, listsSlop, reportCase, standingSubject } from "../src/screens/fee/record.ts";

const item = `0x${"a".repeat(64)}`;

describe("fee record recording spelling", () => {
  it("reads a padded fee record the same as an ordinary one", () => {
    expect(feeRoute(" SlopDotCash ", " slopdotcash ", " 42 ")).toEqual({ owner: "SlopDotCash", repo: "slopdotcash", number: 42 });
    expect(reportCase(" sc_12345678 ")).toBe("sc_12345678");
    expect(standingSubject(" 42 ", ` ${item.toUpperCase().replace("0X", "0x")} `)).toEqual({ kind: "StandingDeposit", githubId: "42", item });
    expect(feeRatesOf({ schema: " Slop-Submission-Fee-Rate-V1 ", rate: null, previous: null })).toEqual({ current: null, previous: null });
    expect(listsSlop({ due: [{ symbol: " slop " }] })).toBe(true);
  });

  it("still reads an ordinary fee record as before", () => {
    expect(feeRoute("SlopDotCash", "slopdotcash", "42")?.number).toBe(42);
    expect(feeRoute("SlopDotCash", "..", "42")).toBeUndefined();
    expect(standingSubject("   ", item)).toBeUndefined();
    expect(listsSlop({ due: [{ symbol: "USDC" }] })).toBe(false);
  });
});
