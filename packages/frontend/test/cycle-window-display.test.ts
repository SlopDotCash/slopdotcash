// spec/settlement/monthly.md, "Story: Propose one month once from accepted work"
import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { paidCycle } from "../src/screens/cycles/fixtures.ts";
import { contributionWindowText, stagesOf } from "../src/screens/cycles/stages.ts";
import { failureMessage } from "../src/screens/setup/proposal/run.ts";

const cases = [
  ["2026-11", "2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z", "Nov 1, 2026–Nov 30, 2026"],
  ["2026-12", "2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "Dec 1, 2026–Dec 31, 2026"],
  ["2028-02", "2028-02-01T00:00:00.000Z", "2028-03-01T00:00:00.000Z", "Feb 1, 2028–Feb 29, 2028"],
  ["2026-11", "2026-11-15T00:00:00.000Z", "2026-12-01T00:00:00.000Z", "Nov 15, 2026–Nov 30, 2026"],
  ["2027-01", "2027-01-01T00:00:00.000Z", "2027-01-15T12:00:00.000Z", "Jan 1, 2027–Jan 15, 2027"],
] as const;

describe("cycle contribution window display", () => {
  it.each(cases)("shows the last included day for %s", (cycleId, from, to, expected) => {
    const period = parsePeriod(cycleId);
    if (period === undefined) throw new Error(cycleId);
    const record = { ...paidCycle, cycleId, contributionWindow: { from, to } };
    const { stages } = stagesOf({ record, view: undefined, period, capMinor: 0n, from, to, nowMs: Date.parse("2026-12-08T00:00:00.000Z") });
    expect(contributionWindowText(from, to)).toBe(expected);
    expect(stages[0]?.description).toBe(expected);
  });
});

describe("proposal run failure message (spec/frontend/requests.md, \"Loading, empty, stale, denied, invalid and unavailable remain distinct\")", () => {
  it("shows a failure thrown as a string instead of the fallback", () => {
    expect(failureMessage(Cause.fail("Repository lookup failed"), "fallback")).toBe("Repository lookup failed");
    expect(failureMessage(Cause.fail(new Error("boom")), "fallback")).toBe("boom");
    expect(failureMessage(Cause.fail(""), "fallback")).toBe("fallback");
  });
});
