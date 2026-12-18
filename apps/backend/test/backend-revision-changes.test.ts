// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import { appendedRepositories, classified } from "../src/projects/owner/revisionChanges.ts";

describe("appended repositories", () => {
  it("returns appended repository objects", () => {
    expect(appendedRepositories({ repositories: [{ id: "a" }] }, { repositories: [{ id: "a" }, { id: "b" }] })).toEqual([{ id: "b" }]);
  });

  it("does not count a non-object entry as an appended repository", () => {
    const previous = { repositories: [{ id: "a" }] };
    for (const entry of ["b", null, 42, [{ id: "b" }]]) {
      expect(appendedRepositories(previous, { repositories: [{ id: "a" }, entry] })).toBeUndefined();
    }
    expect(classified(previous, { repositories: [{ id: "a" }, "b"] }).restricted).toEqual(["repositories"]);
    expect(classified(previous, { repositories: [{ id: "a" }, { id: "b" }] }).executable).toEqual(["repositories"]);
  });
});
