// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { defaultPathReason, protectedDetail } from "../src/ready/protectedPaths.ts";

describe("a container build or compose recipe is a protected path", () => {
  it.each([
    "Dockerfile",
    "apps/web/Dockerfile.dev",
    "Containerfile",
    "deploy/docker-compose.yml",
    "docker-compose.yaml",
    "compose.yml",
    "compose.yaml",
    "deploy/docker-compose.override.yml",
    "compose.override.yaml",
    "docker-compose.prod.yml",
    "apps/api/api.Dockerfile",
    "apps/api/prod.Containerfile",
  ])("protects %s", (path) => {
    expect(defaultPathReason(path)).toBe("a container build or compose recipe");
  });

  it("names the recipe in the protected detail", () => {
    const detail = protectedDetail(
      [{ filename: "Dockerfile", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-a\n+b" }],
      [],
    );
    expect(detail).toBe("a container build or compose recipe (Dockerfile)");
  });

  it.each(["src/index.ts", "docs/dockerfile-notes.md", "docs/compose-guide.md", "docs/my-compose.yml", "compose.yml.bak"])("leaves %s unprotected", (path) => {
    expect(defaultPathReason(path)).toBeNull();
  });
});
