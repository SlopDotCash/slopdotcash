// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { describe, expect, it } from "vitest";
import { repositoryRegistryOf } from "../src/reads/registryTerms.ts";

const bootWith = (githubUrl: string, aliases?: string[]) =>
  ({
    projects: [
      {
        id: "escrow-demo",
        status: "active",
        authority: { repositoryNodeId: "R_3101" },
        repositories: [
          {
            id: "owner/escrow-demo",
            ...(aliases === undefined ? {} : { aliases }),
            displayName: "owner/escrow-demo",
            githubUrl,
            description: "Research tooling repository.",
            integrationBranch: "main",
          },
        ],
        skill: { sourcePath: "skills/project-contributor-template" },
      },
    ],
    error: undefined,
  }) as never;

const targetsOf = (githubUrl: string, aliases?: string[]) => repositoryRegistryOf(bootWith(githubUrl, aliases)).targets;

describe("registry terms repository githubUrl", () => {
  it("a repository url on another host, scheme or path shape registers no collection target (spec/frontend/registry.md, \"A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale\")", () => {
    for (const githubUrl of [
      "https://evil.example/owner/escrow-demo",
      "http://github.com/owner/escrow-demo",
      "https://github.com/owner/escrow-demo/issues/1",
      "https://github.com/owner/escrow-demo?tab=readme",
      "https://github.com/owner/escrow-demo#readme",
      "https://user@github.com/owner/escrow-demo",
      "https://github.com/someone-else/other-repo",
      "not a url",
    ]) {
      expect(targetsOf(githubUrl)).toEqual([]);
    }
  });

  it("the canonical repository url, its trailing-slash form and a registered alias still register", () => {
    expect(targetsOf("https://github.com/owner/escrow-demo").map((target) => [target.owner, target.name])).toEqual([["owner", "escrow-demo"]]);
    expect(targetsOf("https://github.com/owner/escrow-demo/")).toHaveLength(1);
    expect(targetsOf("https://github.com/Owner/Escrow-Demo")).toHaveLength(1);
    expect(targetsOf("https://github.com/owner/renamed-demo", ["owner/renamed-demo"])).toHaveLength(1);
  });
});
