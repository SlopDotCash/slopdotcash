// spec/fees/submissionFeeStandingDeposits.md, "Coverage respects the cap, prior merge, withdrawal wait, and irreversible strikes"
import { expect, test } from "vitest";
import { coverReading, standingDepositCovers } from "../src/fee/standingRules.ts";

test("a standing deposit paid on a day the calendar lacks covers nothing", () => {
  const covers = (paidAt: string, openedAt: string) =>
    standingDepositCovers({
      deposit: { paidAt, withdrawRequestedAt: null, outcome: null },
      accepted: true,
      mergedOnProject: true,
      openCovered: 0,
      openedAt,
    });
  expect(covers("2027-02-28T00:00:00.000Z", "2027-03-02T00:00:00.000Z")).toBe(true);
  expect(covers("2028-02-29T00:00:00.000Z", "2028-03-01T00:00:00.000Z")).toBe(true);
  expect(covers("2027-02-30T00:00:00.000Z", "2027-03-02T00:00:00.000Z")).toBe(false);
  expect(covers("2027-01-01T00:00:00.000Z", "2027-02-30T00:00:00.000Z")).toBe(false);
});

test("a cover window starting on a day the calendar lacks is unreadable, not rolled into March", () => {
  const now = Date.parse("2027-03-02T12:00:00.000Z");
  const reading = coverReading(
    { window_start: "2027-02-30T00:00:00.000Z", state: "pending", strike_seen_at: null },
    { state: "open", merged: false, closed_at: null, labels: [] },
    now,
  );
  expect(reading.state).toBe("watch");
  expect(reading.unreadableTime).toBe("window_start");
  expect(reading.nextCheckAt).toBe(new Date(now + 24 * 60 * 60 * 1000).toISOString());
});
