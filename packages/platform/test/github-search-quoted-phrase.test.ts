import { describe, expect, it } from "vitest";
import { GitHubWorld } from "../src/testing/github/world.ts";

function worldWithIssues() {
  const world = new GitHubWorld(() => Date.parse("2026-12-14T00:00:00Z"));
  world.addUser({ id: 1, login: "owner" });
  world.addRepo({ id: 2, owner: "owner", name: "repo" });
  world.addIssue({ repo: "owner/repo", author: "owner", title: "error: timeout on save" });
  world.addIssue({ repo: "owner/repo", author: "owner", title: "error handling" });
  return world;
}

describe("GitHubWorld search quoted phrases", () => {
  it("searches a quoted phrase containing a colon as text", () => {
    const world = worldWithIssues();
    expect(world.search('"error: timeout"', () => true).map((item) => item.title)).toEqual(["error: timeout on save"]);
    expect(world.search('-"error: timeout"', () => true).map((item) => item.title)).toEqual(["error handling"]);
  });

  it("keeps the normal cases unchanged", () => {
    const world = worldWithIssues();
    expect(world.search("error", () => true)).toHaveLength(2);
    expect(world.search("is:open", () => true)).toHaveLength(2);
    expect(world.search('"error handling"', () => true).map((item) => item.title)).toEqual(["error handling"]);
  });
});
