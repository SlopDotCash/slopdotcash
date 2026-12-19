// spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
import type { WorkQueue } from "@repo/points/client";
import { describe, expect, it } from "vitest";
import { suggestedWork } from "../src/screens/projects/summary.ts";

const item = (repository: string, url: string) => ({ repository, url, selection: { status: "candidate" } });

const queue = {
  issues: [item("Acme/Engine", "https://github.com/Acme/Engine/issues/1"), item("other/repo", "https://github.com/other/repo/issues/2")],
  pullRequests: [item("ACME/ENGINE", "https://github.com/Acme/Engine/pull/3")],
} as unknown as WorkQueue;

describe("suggestedWork", () => {
  it("keeps candidates from the project's repository whatever case each side writes it in", () => {
    const project = { repositories: [{ id: "acme/engine" }] } as Parameters<typeof suggestedWork>[1];
    expect(suggestedWork(queue, project, []).map(({ url }) => url)).toEqual([
      "https://github.com/Acme/Engine/issues/1",
      "https://github.com/Acme/Engine/pull/3",
    ]);
  });
});
