// spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
import { describe, expect, it } from "vitest";
import { suggestedWork } from "../src/screens/projects/summary.ts";

describe("suggestedWork repository casing", () => {
  it("keeps a candidate whose repository differs from the registry id only by case", () => {
    const queue = {
      issues: [
        { repository: "acme/widget", url: "https://github.com/acme/widget/issues/1", selection: { status: "candidate" } },
        { repository: "other/repo", url: "https://github.com/other/repo/issues/2", selection: { status: "candidate" } },
      ],
      pullRequests: [],
    } as unknown as Parameters<typeof suggestedWork>[0];
    const project = { repositories: [{ id: "Acme/Widget" }] } as unknown as Parameters<typeof suggestedWork>[1];
    expect(suggestedWork(queue, project, []).map((item) => item.url)).toEqual(["https://github.com/acme/widget/issues/1"]);
  });
});
