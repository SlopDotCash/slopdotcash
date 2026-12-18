// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import { appendedRepositories } from "../src/projects/owner/revisionChanges.ts";

describe("appendedRepositories", () => {
  it("refuses a non-object appended entry instead of counting it as an appended repository", () => {
    const previous = { repositories: [{ id: "owner/one" }] };
    expect(appendedRepositories(previous, { repositories: [{ id: "owner/one" }, "owner/two"] })).toBeUndefined();
    expect(appendedRepositories(previous, { repositories: [{ id: "owner/one" }, null] })).toBeUndefined();
    expect(appendedRepositories(previous, { repositories: [{ id: "owner/one" }, ["owner/two"]] })).toBeUndefined();
    expect(appendedRepositories(previous, { repositories: [{ id: "owner/one" }, { id: "owner/two" }] })).toEqual([{ id: "owner/two" }]);
  });
});
