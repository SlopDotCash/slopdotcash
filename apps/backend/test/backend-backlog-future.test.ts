// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"
import { expect, test } from "vitest";
import { backlogFigures, securityOnly } from "../src/projects/backlogRule.ts";

test('a backlog count observed in the future is not a fresh count (spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation")', () => {
  const now = Date.parse("2026-12-14T00:00:00.000Z");
  const future = [{ observedAt: "2026-12-15T00:00:00.000Z", waitingOutside: 60, lastMergedAt: null }];
  const fresh = [{ observedAt: "2026-12-13T23:00:00.000Z", waitingOutside: 60, lastMergedAt: null }];
  expect(backlogFigures(future, now)).toBeNull();
  expect(backlogFigures(fresh, now)?.waiting).toBe(60);
  expect(backlogFigures(fresh, Number.NaN)).toBeNull();
  expect(securityOnly({ securityBounty: { rewardMode: "pool" }, reward: { monthlyCapMinor: "5" } }, Number.NaN)).toBe(false);
  for (const outOfRange of [1e20, -1e20, 8.64e15 + 1]) {
    expect(securityOnly({ securityBounty: { rewardMode: "pool" }, reward: { monthlyCapMinor: "0", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "5" }] } }, outOfRange)).toBe(true);
  }
});
