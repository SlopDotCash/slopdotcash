// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { registryOf, repositoryUrl } from "../src/client/snapshot/checks.vibe";

const repository = {
  id: "acme/widgets", owner: "acme", name: "widgets", displayName: "Widgets",
  githubUrl: "https://github.com/acme/widgets", description: "", integrationBranch: "main",
  projectId: "widgets", nodeId: "R_1", aliases: [],
};
const registry = registryOf({ registered: [repository], targets: [repository], projects: [{ id: "widgets", skillSourcePath: "skills/widgets" }] });

describe("repositoryUrl item segment case", () => {
  it("reads the pull and issues segments in any case", () => {
    expect(repositoryUrl(registry, "https://github.com/acme/widgets/pull/7", "url", "pull-request", 7)).toBeUndefined();
    expect(repositoryUrl(registry, "https://github.com/Acme/Widgets/PULL/7", "url", "pull-request", 7)).toBeUndefined();
    expect(repositoryUrl(registry, "https://github.com/acme/widgets/Issues/7", "url", "issue", 7)).toBeUndefined();
  });

  it("keeps a mismatched kind and an unknown segment refused", () => {
    expect(repositoryUrl(registry, "https://github.com/acme/widgets/PULL/7", "url", "issue", 7)).toContain("kind does not match");
    expect(repositoryUrl(registry, "https://github.com/acme/widgets/discussions/7", "url")).toContain("must identify");
    expect(repositoryUrl(registry, "https://github.com/acme/widgets/iſſues/7", "url", "pull-request", 7)).toContain("must identify");
    expect(repositoryUrl(registry, "https://github.com/acme/widgets/iſſues/7", "url", "issue", 7)).toContain("must identify");
  });
});
