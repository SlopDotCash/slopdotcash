// spec/points/seasons.md, "The model and client table counts the season's pull requests of counted projects with the merge-rate rules and credits merged Points to the declared models and clients"
import { describe, expect, it } from "vitest";
import { seasonOutcomes } from "../src/kernels/seasons.ts";

const keys = { model: (value: string) => value, client: (value: string) => value };

function snapshot(repositories: unknown, pulls: unknown) {
  return {
    generatedAt: "2026-12-25T00:00:00Z",
    window: { from: "2026-12-01T00:00:00Z", to: "2027-01-01T00:00:00Z" },
    repositories,
    pullRequestOutcomes: pulls,
  };
}

describe("season outcomes repository spelling", () => {
  it("a pull naming the repository in another case still counts", () => {
    const outcomes = seasonOutcomes(snapshot(
      [{ id: "Owner/Repo", projectId: "project-a" }],
      [{
        id: "pull-1", repository: "owner/repo", state: "merged",
        openedAt: "2026-12-10T00:00:00Z", outcomeAt: "2026-12-11T00:00:00Z",
        models: [], clients: [],
      }],
    ), keys);
    expect(outcomes.pulls).toHaveLength(1);
    expect(outcomes.pulls?.[0]?.project).toBe("project-a");
  });

  it("a case-variant duplicate repository is still a duplicate", () => {
    expect(() => seasonOutcomes(snapshot(
      [
        { id: "Owner/Repo", projectId: "project-a" },
        { id: "owner/repo", projectId: "project-b" },
      ],
      [],
    ), keys)).toThrow(/twice/u);
  });
});
