// spec/frontend/ownerMonthly.md, "Only a current manager edits, and the editor closes at the cutoff"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { describe, expect, it } from "vitest";
import { awardMonthKey } from "../src/screens/funding/awards/month.ts";

describe("award editor account key", () => {
  it("remounts the month editor when the account changes (spec/frontend/ownerMonthly.md, \"Only a current manager edits, and the editor closes at the cutoff\")", () => {
    expect(awardMonthKey("2026-12", 7)).toBe("2026-12:7");
    expect(awardMonthKey("2026-12", 8)).not.toBe(awardMonthKey("2026-12", 7));
    expect(awardMonthKey("2027-01", 7)).not.toBe(awardMonthKey("2026-12", 7));
  });
});
