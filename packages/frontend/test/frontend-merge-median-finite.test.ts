// spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"
import { describe, expect, it } from "vitest";
import { mergeIndexValid, slopbotSettings } from "../src/screens/projects/summary.ts";

const row = (medianHoursToMerge: number | null) => ({
  repository: "owner/repo",
  observedAt: "2026-12-14T00:00:00.000Z",
  lastAttemptFailed: false,
  lastMergedAt: null,
  waitingOutside: 0,
  waitingCapped: false,
  mergedOutsideLast30Days: 0,
  medianHoursToMerge,
  openOutside: 0,
  openOutsideCapped: false,
});

describe("merge index figures", () => {
  it("reads no merge index whose median names no duration", () => {
    expect(mergeIndexValid(new Map([["p", [row(Number.POSITIVE_INFINITY)]]]))).toBe(false);
    expect(mergeIndexValid(new Map([["p", [row(Number.NaN)]]]))).toBe(false);
    expect(mergeIndexValid(new Map([["p", [row(2.5)]]]))).toBe(true);
    expect(mergeIndexValid(new Map([["p", [row(null)]]]))).toBe(true);
    expect(slopbotSettings({ status: "active", record: { slopbot: { intakeCap: -3 } } }).intakeCap).toBe(0);
    expect(slopbotSettings({ status: "active", record: { slopbot: { intakeCap: 3 } } }).intakeCap).toBe(3);
  });
});
