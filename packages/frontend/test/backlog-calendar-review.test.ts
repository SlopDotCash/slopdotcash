// spec/backend/backlogRule.md, "The lists leave an out-of-rotation project out and its page says why"
import { expect, test } from "vitest";
import { type MergeRows, projectBacklogNotice, projectOutOfRotation } from "../src/screens/projects/summary.ts";

test("an impossible observation does not hide an active pool, and an impossible merge does not clear dormancy", () => {
  const now = Date.parse("2027-03-02T12:00:00.000Z");
  const project = { id: "pool", status: "active", record: {}, securityBounty: undefined, reward: { kind: "monthly-pool", monthlyCapMinor: 1n, monthlyCapDisplay: "$1", cycleCaps: [] } } as const;
  const row = { repository: "test/pool", observedAt: "2027-02-30T00:00:00.000Z", lastAttemptFailed: false, lastMergedAt: null, waitingOutside: 60, waitingCapped: false, mergedOutsideLast30Days: 0, medianHoursToMerge: null, openOutside: 60, openOutsideCapped: false };
  const merge = (patch: Partial<MergeRows[number]>) => ({ status: "Current" as const, value: new Map([[project.id, [{ ...row, ...patch }]]]) });
  const recent = merge({ observedAt: "2027-03-02T00:00:00.000Z" });
  expect(projectOutOfRotation(project, recent, now)).toBe(true);
  expect(projectOutOfRotation(project, merge({}), now)).toBe(false);
  expect(projectBacklogNotice(project, merge({}), now)).toBeUndefined();
  const invalidMerge = merge({ observedAt: "2027-03-02T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2027-02-30T00:00:00Z" });
  expect(projectOutOfRotation(project, invalidMerge, now)).toBe(true);
  const leapMerge = merge({ observedAt: "2027-03-02T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2024-02-29T00:00:00Z" });
  expect(projectOutOfRotation(project, leapMerge, now)).toBe(true);
});
