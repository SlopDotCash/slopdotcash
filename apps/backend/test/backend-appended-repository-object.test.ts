// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import { appendedRepositories, classified } from "../src/projects/owner/revisionChanges.ts";

describe("appended repositories", () => {
  it("does not read a non-object entry as an appended repository", () => {
    expect(appendedRepositories({ repositories: [{ id: "a/one" }] }, { repositories: [{ id: "a/one" }, "junk"] })).toBeUndefined();
    expect(appendedRepositories({ repositories: [] }, { repositories: [null] })).toBeUndefined();
    expect(classified({ repositories: [{ id: "a/one" }] }, { repositories: [{ id: "a/one" }, "junk"] }).restricted).toEqual(["repositories"]);
  });

  it("still reads an appended repository object", () => {
    expect(appendedRepositories({ repositories: [{ id: "a/one" }] }, { repositories: [{ id: "a/one" }, { id: "a/two" }] }))
      .toEqual([{ id: "a/two" }]);
    expect(appendedRepositories({ repositories: [{ id: "a/one" }] }, { repositories: [{ id: "a/one" }] })).toEqual([]);
  });
});
