// spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
import type { WorkQueue } from "@repo/points/client";
import { describe, expect, it } from "vitest";
import { suggestedWork } from "../src/screens/projects/summary.ts";

const candidate = (repository: string, number: number) => ({
  repository,
  url: `https://github.com/${repository}/issues/${number}`,
  selection: { status: "candidate", reasons: [] },
});

describe("suggested work repository names", () => {
  it("keeps candidates recorded under a repository alias or another letter case", () => {
    const queue = {
      issues: [candidate("Octo/Engine-Old", 1), candidate("octo/engine", 2), candidate("other/project", 3)],
      pullRequests: [],
    } as unknown as WorkQueue;
    const project = { repositories: [{ id: "octo/engine", aliases: ["octo/engine-old"] }] };

    expect(suggestedWork(queue, project, []).map((item) => item.url)).toEqual([
      "https://github.com/Octo/Engine-Old/issues/1",
      "https://github.com/octo/engine/issues/2",
    ]);
  });
});
