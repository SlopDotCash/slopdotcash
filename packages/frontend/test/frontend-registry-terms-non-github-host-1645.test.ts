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
describe("registry repository URL host", () => {
  it("registers nothing for a URL off GitHub", () => {
    expect(registryOf("https://example.com/alice/repo").registered).toEqual([]);
    expect(registryOf("http://github.com/alice/repo").registered).toEqual([]);
    expect(registryOf("https://github.com.evil.example/alice/repo").registered).toEqual([]);
  });
  it("still registers an ordinary GitHub URL as before", () => {
    const registered = registryOf("https://github.com/alice/repo").registered;
    expect(registered).toHaveLength(1);
    expect(registered[0]).toMatchObject({ owner: "alice", name: "repo" });
  });
});
