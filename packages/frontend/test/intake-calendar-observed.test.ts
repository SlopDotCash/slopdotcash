// spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"
import { expect, test } from "vitest";
import { type MergeRows, projectHeld } from "../src/screens/projects/summary.ts";

test("an intake count observed on an impossible day pauses nothing", () => {
  const now = Date.parse("2027-03-02T12:00:00.000Z");
  const project = { id: "pool", status: "active", record: { slopbot: { intakeCap: 5 } } };
  const row = { repository: "test/pool", observedAt: "2027-02-30T00:00:00.000Z", lastAttemptFailed: false, lastMergedAt: null, waitingOutside: 0, waitingCapped: false, mergedOutsideLast30Days: 0, medianHoursToMerge: null, openOutside: 5, openOutsideCapped: false };
  const merge = (patch: Partial<MergeRows[number]>) => ({ status: "Current" as const, value: new Map([[project.id, [{ ...row, ...patch }]]]) });
  expect(projectHeld(project, merge({ observedAt: "2027-03-02T00:00:00.000Z" }), now)).toBe(true);
  expect(projectHeld(project, merge({}), now)).toBe(false);
});
