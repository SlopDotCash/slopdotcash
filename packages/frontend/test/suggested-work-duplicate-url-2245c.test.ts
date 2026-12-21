// spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
import type { WorkQueue } from "@repo/points/client";
import { describe, expect, it } from "vitest";
import { suggestedWork } from "../src/screens/projects/summary.ts";

function item(url: string) {
  return { url, repository: "owner/repo", selection: { status: "candidate" } };
}

const project = { repositories: [{ id: "owner/repo" }] };

describe("suggestedWork duplicate url", () => {
  it("lists a repeated work url once", () => {
    const queue = {
      issues: [item("https://github.com/owner/repo/issues/7"), item("https://github.com/owner/repo/issues/8")],
      pullRequests: [item("HTTPS://GITHUB.COM/OWNER/REPO/ISSUES/7")],
    } as unknown as WorkQueue;
    const rows = suggestedWork(queue, project, []);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.url)).toContain("https://github.com/owner/repo/issues/7");
    expect(rows.map((row) => row.url)).toContain("https://github.com/owner/repo/issues/8");
  });

  it("still lists ordinary distinct work", () => {
    const queue = {
      issues: [item("https://github.com/owner/repo/issues/7")],
      pullRequests: [],
    } as unknown as WorkQueue;
    expect(suggestedWork(queue, project, []).map((row) => row.url)).toEqual(["https://github.com/owner/repo/issues/7"]);
  });
});
