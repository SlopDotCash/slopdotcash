// spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
import { describe, expect, it } from "vitest";
import { suggestedWork } from "../src/screens/projects/summary.ts";

const item = (repository: string, url: string, status = "candidate") => ({ repository, url, selection: { status } });

describe("suggested work repository names", () => {
  it("matches a repository by alias and by case-insensitive id, like the wanted read in the same module", () => {
    const queue = {
      issues: [
        item("acme/old-widgets", "https://github.com/acme/old-widgets/issues/1"),
        item("ACME/Widgets", "https://github.com/acme/widgets/issues/2"),
        item("acme/other", "https://github.com/acme/other/issues/3"),
        item("acme/widgets", "https://github.com/acme/widgets/issues/4", "taken"),
      ],
      pullRequests: [item("acme/widgets", "https://github.com/acme/widgets/pull/5")],
    } as unknown as Parameters<typeof suggestedWork>[0];
    const project = {
      repositories: [{ id: "acme/widgets", aliases: ["acme/old-widgets"], githubUrl: "https://github.com/Acme/Widgets" }],
    } as unknown as Parameters<typeof suggestedWork>[1];
    expect(suggestedWork(queue, project, []).map(({ url }) => url)).toEqual([
      "https://github.com/acme/old-widgets/issues/1",
      "https://github.com/acme/widgets/issues/2",
      "https://github.com/acme/widgets/pull/5",
    ]);
  });
});
