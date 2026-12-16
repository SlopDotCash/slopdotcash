// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import { appendedRepositories, classified } from "../src/projects/owner/revisionChanges.ts";

describe("appended repositories", () => {
  it("an appended entry that is not an object is not an appended repository", () => {
    const previous = { repositories: [{ id: "acme/widget" }] };
    for (const entry of ["acme/other", null, 42, ["acme/other"]]) {
      const next = { repositories: [{ id: "acme/widget" }, entry] };
      expect(appendedRepositories(previous, next)).toBeUndefined();
      expect(classified(previous, next).restricted).toContain("repositories");
      expect(classified(previous, next).executable).not.toContain("repositories");
    }
  });

  it("an appended repository object still counts as appended", () => {
    const previous = { repositories: [{ id: "acme/widget" }] };
    const next = { repositories: [{ id: "acme/widget" }, { id: "acme/other" }] };
    expect(appendedRepositories(previous, next)).toEqual([{ id: "acme/other" }]);
    expect(classified(previous, next).executable).toContain("repositories");
  });
});
