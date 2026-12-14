// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import { appendedRepositories, same } from "../src/projects/owner/revisionChanges.ts";

describe("appended repositories", () => {
  it("appends no repository that is not an object", () => {
    expect(appendedRepositories({ repositories: [{ id: 1 }] }, { repositories: [{ id: 1 }, "x"] })).toBeUndefined();
    expect(appendedRepositories({ repositories: [{ id: 1 }] }, { repositories: [{ id: 1 }, null] })).toBeUndefined();
    expect(appendedRepositories({ repositories: [{ id: 1 }] }, { repositories: [{ id: 1 }, { id: 2 }] })).toEqual([{ id: 2 }]);
    expect(same(undefined, null)).toBe(false);
    expect(same(null, null)).toBe(true);
    expect(same({ a: 1 }, { a: 1 })).toBe(true);
  });
});
