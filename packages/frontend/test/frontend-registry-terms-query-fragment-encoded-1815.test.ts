// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { describe, expect, it } from "vitest";
import { repositoryRegistryOf } from "../src/reads/registryTerms.ts";
const registryOf = (githubUrl: string) =>
  repositoryRegistryOf({
    projects: [{
      id: "demo",
      status: "active",
      authority: { repositoryNodeId: "node-1" },
      repositories: [{ id: "alice/repo", displayName: "Repo", githubUrl, description: "", integrationBranch: "main" }],
      skill: { sourcePath: "skills" },
    }],
  } as never);
describe("registry repository URL query, fragment, and encoded slash", () => {
  it("registers nothing for a view of a repository or an encoded segment", () => {
    expect(registryOf("https://github.com/alice/repo?tab=readme").registered).toEqual([]);
    expect(registryOf("https://github.com/alice/repo#readme").registered).toEqual([]);
    expect(registryOf("https://github.com/alice%2Fbob/repo").registered).toEqual([]);
    expect(registryOf("https://github.com/alice/re%2Fpo").registered).toEqual([]);
  });
  it("still registers an ordinary GitHub URL as before", () => {
    for (const url of ["https://github.com/alice/repo", "https://github.com/alice/repo/"]) {
      const registered = registryOf(url).registered;
      expect(registered).toHaveLength(1);
      expect(registered[0]).toMatchObject({ owner: "alice", name: "repo" });
    }
  });
});
