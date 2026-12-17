import { expect, it } from "vitest";
import { whoBuildsSnapshotOf } from "../../src/projections/statistics.ts";

const snapshot = (patch: Record<string, unknown> = {}) => JSON.stringify({
  generatedAt: "2026-12-17", leaderboardGeneratedAt: "2026-12-17",
  window: { days: 30, from: "2026-11-17", to: "2026-12-17" }, ruleVersion: "v1",
  contributors: 1, noFootprint: 0, unclassifiable: 0, externalRepos: 0, externalReposExMass: 0,
  externalPrsExMass: 0, contributorsWithExternal: 0, aiRepoMedianStars: 0, aiRepoShareUnder10: 0,
  cohorts: [{ name: "core", size: 1, classifiable: 1, aiPrimary: 0, aiExternalPr: 0 }],
  focus: [{ area: "frontend", repos: 1, prs: 1, contributors: 1, primaryContributors: 1 }],
  topAi: [], recognizable: [], topOther: [], massAccounts: [], ...patch,
});
const bad = ["", " ", " named", "named "];

it("reads a who-builds snapshot naming its window and rule version", () => {
  expect(whoBuildsSnapshotOf(snapshot())).toBeDefined();
});
it("refuses a who-builds snapshot with an unnamed or padded window or rule version", () => {
  for (const value of bad) {
    expect(whoBuildsSnapshotOf(snapshot({ window: { days: 30, from: value, to: "2026-12-17" } }))).toBeUndefined();
    expect(whoBuildsSnapshotOf(snapshot({ window: { days: 30, from: "2026-11-17", to: value } }))).toBeUndefined();
    expect(whoBuildsSnapshotOf(snapshot({ ruleVersion: value }))).toBeUndefined();
  }
});
