// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import { pendingRepositories } from "../src/screens/setup/update/revision.ts";

const pending = (id: string, githubId: string) => ({
  entry: {
    id,
    displayName: id,
    githubUrl: `https://github.com/${id}`,
    description: "Documentation for the engine project.",
    integrationBranch: "main",
    githubId,
    nodeId: `R_${githubId}`,
  },
  ownDescription: false,
});

describe("pendingRepositories duplicates", () => {
  it("refuses a saved list naming one repository twice", () => {
    expect(pendingRepositories(JSON.stringify([pending("acme/widget", "4242"), pending("Acme/Widget", "4242")]))).toEqual([]);
    expect(pendingRepositories(JSON.stringify([pending("acme/widget", "4242"), pending("acme/other", "4242")]))).toEqual([]);
  });

  it("keeps distinct repositories", () => {
    const list = [pending("acme/widget", "4242"), pending("acme/other", "4243")];
    expect(pendingRepositories(JSON.stringify(list))).toHaveLength(2);
  });
});
