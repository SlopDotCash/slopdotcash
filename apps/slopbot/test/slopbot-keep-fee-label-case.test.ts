// spec/slopbot/submissionFeeGate.md, "An ask that stops applying is taken back and its unpaid item removed"
import { expect, test } from "vitest";
import { coverMarkTimeNeeded, coverReading } from "../src/fee/standingRules.ts";

test('a keep-fee label spelled in another case still marks the pull request (spec/slopbot/submissionFeeGate.md, "An ask that stops applying is taken back and its unpaid item removed")', () => {
  const cover = { window_start: "2026-12-01T00:00:00.000Z", state: "watch", strike_seen_at: null } as const;
  const pull = { state: "closed", merged: false, closed_at: "2026-12-10T00:00:00.000Z", labels: [{ name: "Slop-Keep-Fee" }] };
  const now = Date.parse("2026-12-23T00:00:00.000Z");
  expect(coverMarkTimeNeeded(cover, pull, now)).toBe(true);
  expect(coverReading(cover, pull, now).state).toBe("pending");
  expect(coverMarkTimeNeeded(cover, { ...pull, labels: [{ name: "other" }] }, now)).toBe(false);
});
