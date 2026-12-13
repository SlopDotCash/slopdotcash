import { describe, expect, it } from "vitest";
import { suggestedWork } from "../src/screens/projects/summary.ts";

describe("suggestedWork", () => {
  it('matches a work item by repository alias or differing case, like the wanted read (spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before")', () => {
    const item = (repository: string, url: string) => ({ repository, url, selection: { status: "candidate" } });
    const queue = {
      issues: [
        item("slopdotcash/tool", "https://github.com/SlopDotCash/tool/issues/1"),
        item("old-owner/tool", "https://github.com/old-owner/tool/issues/2"),
        item("other/tool", "https://github.com/other/tool/issues/3"),
      ],
      pullRequests: [],
    };
    const project = { repositories: [{ id: "SlopDotCash/tool", aliases: ["old-owner/tool"], githubUrl: "https://github.com/SlopDotCash/tool" }] };
    const shown = suggestedWork(queue as never, project as never, []);
    expect(shown.map(({ url }) => url)).toEqual([
      "https://github.com/SlopDotCash/tool/issues/1",
      "https://github.com/old-owner/tool/issues/2",
    ]);
  });
});
