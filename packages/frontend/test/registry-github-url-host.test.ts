// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { describe, expect, it } from "vitest";
import { repositoryRegistryOf } from "../src/reads/registryTerms.ts";

const bootWith = (githubUrl: string) =>
  ({
    freshness: undefined,
    error: undefined,
    projects: [
      {
        id: "demo",
        status: "active",
        authority: { repositoryNodeId: "R_1" },
        repositories: [{ id: "owner/repo", displayName: "Repo", githubUrl, description: "", integrationBranch: "main" }],
        skill: { sourcePath: "SKILL.md" },
      },
    ],
  }) as never;

describe("repositoryRegistryOf", () => {
  it("does not read a GitHub owner and name out of an address on another host", () => {
    expect(repositoryRegistryOf(bootWith("https://evil.example/owner/repo")).registered).toEqual([]);
    expect(repositoryRegistryOf(bootWith("https://github.com@evil.example/owner/repo")).registered).toEqual([]);
    expect(repositoryRegistryOf(bootWith("http://github.com/owner/repo")).registered).toEqual([]);
  });

  it("still registers an ordinary GitHub repository address", () => {
    const registered = repositoryRegistryOf(bootWith("https://github.com/owner/repo")).registered;
    expect(registered.map(({ owner, name }) => [owner, name])).toEqual([["owner", "repo"]]);
  });
});
