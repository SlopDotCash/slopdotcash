// spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
import { describe, expect, it } from "vitest";
import { type MergeIndex, wantedReadOf } from "../src/screens/projects/summary.ts";

const project = {
  id: "slop",
  status: "active",
  record: { slopbot: { wantedIssues: true } },
  repositories: [{ id: " Owner/Repo ", aliases: [" Alias/Repo "] }],
} as unknown as Parameters<typeof wantedReadOf>[0];

function mergeFor(repository: string): { status: "Current"; value: MergeIndex } {
  return {
    status: "Current",
    value: new Map([
      [
        "slop",
        [
          {
            repository,
            wantedLabel: "slop-wanted",
            wantedIssues: [{ number: 7, title: "Wanted", url: "https://github.com/alias/repo/issues/7", openPullRequests: 0 }],
          },
        ],
      ],
    ]) as unknown as MergeIndex,
  };
}

describe("wantedReadOf repository names", () => {
  it("finds wanted issues under a padded alias", () => {
    const { issues } = wantedReadOf(project, mergeFor("alias/repo"));
    expect(issues.map((issue) => issue.url)).toEqual(["https://github.com/alias/repo/issues/7"]);
  });

  it("still finds wanted issues under an ordinary repository name", () => {
    const { issues } = wantedReadOf(project, mergeFor("owner/repo"));
    expect(issues.map((issue) => issue.url)).toEqual(["https://github.com/alias/repo/issues/7"]);
  });
});
