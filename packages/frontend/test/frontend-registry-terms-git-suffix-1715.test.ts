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
describe("registry repository URL .git suffix", () => {
  it("registers the repository behind a clone-form URL", () => {
    const registered = registryOf("https://github.com/alice/repo.git").registered;
    expect(registered).toHaveLength(1);
    expect(registered[0]).toMatchObject({ owner: "alice", name: "repo" });
    expect(registryOf("https://github.com/alice/.git").registered).toEqual([]);
  });
  it("still registers an ordinary GitHub URL as before", () => {
    const registered = registryOf("https://github.com/alice/repo").registered;
    expect(registered).toHaveLength(1);
    expect(registered[0]).toMatchObject({ owner: "alice", name: "repo" });
  });
});
