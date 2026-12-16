import { expect, it } from "vitest";
import { whoBuildsSnapshotOf } from "../../src/projections/statistics.ts";

const snapshot = (name: string, area: string) => JSON.stringify({
  generatedAt: "2026-12-16", leaderboardGeneratedAt: "2026-12-16",
  window: { days: 30, from: "2026-11-16", to: "2026-12-16" }, ruleVersion: "v1",
  contributors: 1, noFootprint: 0, unclassifiable: 0, externalRepos: 0, externalReposExMass: 0,
  externalPrsExMass: 0, contributorsWithExternal: 0, aiRepoMedianStars: 0, aiRepoShareUnder10: 0,
  cohorts: [{ name, size: 1, classifiable: 1, aiPrimary: 0, aiExternalPr: 0 }],
  focus: [{ area, repos: 1, prs: 1, contributors: 1, primaryContributors: 1 }],
  topAi: [], recognizable: [], topOther: [], massAccounts: [],
});
const bad = ["", " ", " named", "named "];

it("reads a who-builds snapshot naming its cohorts and focus areas", () => {
  expect(whoBuildsSnapshotOf(snapshot("core", "frontend"))).toBeDefined();
});
it("refuses a who-builds snapshot with an unnamed or padded cohort name or focus area", () => {
  for (const value of bad) {
    expect(whoBuildsSnapshotOf(snapshot(value, "frontend"))).toBeUndefined();
    expect(whoBuildsSnapshotOf(snapshot("core", value))).toBeUndefined();
  }
});
