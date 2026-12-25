// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { describe, expect, it } from "vitest";
import { repositoryRegistryOf } from "../src/reads/registryTerms.ts";

const boot = (githubUrl: string) =>
  ({
    freshness: { tag: "RegistryLive" },
    projects: [
      {
        id: "acme-project",
        status: "active",
        authority: { repositoryNodeId: "R_1" },
        repositories: [
          {
            id: "acme-widget",
            displayName: "Widget",
            githubUrl,
            description: "A widget",
            integrationBranch: "main",
          },
        ],
        skill: { sourcePath: "skills/widget" },
      },
    ],
    error: undefined,
  }) as unknown as Parameters<typeof repositoryRegistryOf>[0];

describe("registry repository GitHub URL", () => {
  it("registers a canonical GitHub repository URL", () => {
    const registry = repositoryRegistryOf(boot("https://github.com/acme/widget.js"));
    expect(registry.registered).toHaveLength(1);
    expect(registry.registered[0]).toMatchObject({ owner: "acme", name: "widget.js" });
    expect(registry.targets).toHaveLength(1);
  });

  it("does not register a repository URL that is not a canonical GitHub repository", () => {
    for (const githubUrl of [
      "https://gitlab.com/acme/widget",
      "http://github.com/acme/widget",
      "https://github.com:8443/acme/widget",
      "https://user:pass@github.com/acme/widget",
      "https://github.com/acme/widget/issues/1",
      "https://github.com/acme/widget?tab=readme",
      "https://github.com/acme%2Fevil/widget",
      "javascript://x/acme/widget",
    ]) {
      const registry = repositoryRegistryOf(boot(githubUrl));
      expect(registry.registered, githubUrl).toHaveLength(0);
      expect(registry.targets, githubUrl).toHaveLength(0);
    }
  });
});
