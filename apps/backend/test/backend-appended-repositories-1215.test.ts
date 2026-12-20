// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import { appendedRepositories } from "../src/projects/owner/revisionChanges.ts";

describe("appendedRepositories", () => {
  it("returns an appended repository object", () => {
    const previous = { repositories: [{ id: "one" }] };
    expect(appendedRepositories(previous, { repositories: [{ id: "one" }, { id: "two" }] })).toEqual([{ id: "two" }]);
  });

  it("does not count an appended non-object as an appended repository", () => {
    const previous = { repositories: [{ id: "one" }] };
    for (const entry of ["two", 2, null, ["two"]]) {
      expect(appendedRepositories(previous, { repositories: [{ id: "one" }, entry] })).toBeUndefined();
    }
  });
});
