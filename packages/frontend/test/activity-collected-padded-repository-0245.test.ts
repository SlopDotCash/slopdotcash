// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import { projectActivityCollected } from "../src/projections/projectView.ts";

const snapshot = (collectedId: string) =>
  ({ window: { from: "2026-12-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" }, repositories: [{ id: collectedId }] }) as never;

const project = (countsFrom?: string) =>
  ({
    id: "project",
    rewardStartAt: "2026-01-01T00:00:00.000Z",
    repositories: [{ id: "owner/repo", countsFrom }],
    payoutExclusions: [],
    reward: { kind: "monthly-pool" },
  }) as never;

describe("collected activity spelling", () => {
  it("reads a padded collected repository as collected, blank countsFrom included", () => {
    expect(projectActivityCollected(snapshot(" Owner/Repo "), project(" "), "2026-12")).toBe(true);
    expect(projectActivityCollected(snapshot("owner/repo"), project(), "2026-12")).toBe(true);
  });

  it("still reads a different repository as not collected", () => {
    expect(projectActivityCollected(snapshot("other/repo"), project(), "2026-12")).toBe(false);
  });
});
