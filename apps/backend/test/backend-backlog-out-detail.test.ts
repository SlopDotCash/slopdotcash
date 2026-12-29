// spec/backend/backlogRule.md, "A project returns by itself at the first recent read that clears it"
import { describe, expect, it } from "vitest";
import { backlogOutDetail, backlogState } from "../src/projects/backlogRule.ts";

const project = { status: "active", reward: { kind: "monthly-pool" } };
const now = Date.parse("2026-12-29T00:00:00.000Z");

function outDetail(waiting: number, mergedDaysAgo: number | null): string {
  const state = backlogState(project, [{
    observedAt: new Date(now).toISOString(),
    waitingOutside: waiting,
    lastMergedAt: mergedDaysAgo === null ? null : new Date(now - mergedDaysAgo * 24 * 60 * 60 * 1000).toISOString(),
  }], now);
  expect(state.outOfRotation).toBe(true);
  return backlogOutDetail(state);
}

describe("backlog out-of-rotation notice", () => {
  it("names both return conditions when the project is over the limit and dormant", () => {
    expect(outDetail(50, 20)).toContain(
      "It returns by itself once fewer than 50 wait and either nothing waits or a pull request was merged within 14 days.",
    );
    expect(outDetail(50, null)).toContain(
      "It returns by itself once fewer than 50 wait and either nothing waits or a pull request was merged within 14 days.",
    );
  });

  it("names only the backlog condition when a recent merge clears dormancy", () => {
    expect(outDetail(50, 2)).toContain("It returns by itself once fewer than 50 wait.");
  });

  it("names only the merge condition when the project is dormant alone", () => {
    expect(outDetail(3, 20)).toContain("It returns by itself once a maintainer merges.");
  });
});
