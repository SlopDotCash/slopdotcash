import { expect, it } from "vitest";
import { whoBuildsSnapshotOf } from "../../src/projections/statistics.ts";

const snapshot = (repo: string, otherRepo: string, login: string) => JSON.stringify({
  generatedAt: "2026-12-17", leaderboardGeneratedAt: "2026-12-17",
  window: { days: 30, from: "2026-11-17", to: "2026-12-17" }, ruleVersion: "v1",
  contributors: 1, noFootprint: 0, unclassifiable: 0, externalRepos: 0, externalReposExMass: 0,
  externalPrsExMass: 0, contributorsWithExternal: 0, aiRepoMedianStars: 0, aiRepoShareUnder10: 0,
  cohorts: [{ name: "core", size: 1, classifiable: 1, aiPrimary: 0, aiExternalPr: 0 }],
  focus: [{ area: "frontend", repos: 1, prs: 1, contributors: 1, primaryContributors: 1 }],
  topAi: [{ repo, prs: 1, contributors: 1, stars: 1, desc: "demo" }],
  recognizable: [{ repo, prs: 1, contributors: 1, stars: 1 }],
  topOther: [{ repo: otherRepo, prs: 1, area: "frontend", stars: 1, desc: "demo" }],
  massAccounts: [{ login, prs: 1, repos: 1 }],
});
const bad = ["", " ", " named", "named "];

it("reads a who-builds snapshot naming its repositories and mass accounts", () => {
  expect(whoBuildsSnapshotOf(snapshot("owner/repo", "owner/other", "octocat"))).toBeDefined();
});
it("refuses a who-builds snapshot with an unnamed or padded repository or login", () => {
  for (const value of bad) {
    expect(whoBuildsSnapshotOf(snapshot(value, "owner/other", "octocat"))).toBeUndefined();
    expect(whoBuildsSnapshotOf(snapshot("owner/repo", value, "octocat"))).toBeUndefined();
    expect(whoBuildsSnapshotOf(snapshot("owner/repo", "owner/other", value))).toBeUndefined();
  }
});
