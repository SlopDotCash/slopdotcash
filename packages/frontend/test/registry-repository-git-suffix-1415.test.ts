import { describe, expect, it } from "vitest";
import { repositoryRegistryOf } from "../src/reads/registryTerms.ts";

const boot = (githubUrl: string) => ({
  freshness: undefined,
  error: undefined,
  projects: [{
    id: "demo",
    status: "active",
    authority: { repositoryNodeId: "node-1" },
    repositories: [{ id: "demo-repo", displayName: "Demo", githubUrl, description: "", integrationBranch: "main" }],
    skill: { sourcePath: "SKILL.md" },
  }],
}) as never;

describe("repositoryRegistryOf", () => {
  it("strips a .git suffix from the repository name", () => {
    const registry = repositoryRegistryOf(boot("https://github.com/Owner/repo.git"));
    expect(registry.registered[0]?.owner).toBe("Owner");
    expect(registry.registered[0]?.name).toBe("repo");
  });
  it("keeps a plain name and drops a suffix-only name", () => {
    expect(repositoryRegistryOf(boot("https://github.com/Owner/repo")).registered[0]?.name).toBe("repo");
    expect(repositoryRegistryOf(boot("https://github.com/Owner/.git")).registered).toEqual([]);
  });
});
