import { describe, expect, it } from "vitest";
import { defaultPathReason, protectedDetail } from "../src/ready/protectedPaths.ts";

describe("a dev container recipe is a protected path (spec/slopbot/readyLabel.md, \"A changed file is protected when it is deleted, on a default or owner path, or has no text diff\")", () => {
  it.each([
    ".devcontainer/devcontainer.json",
    ".devcontainer.json",
    "devcontainer.json",
    "apps/api/.devcontainer/devcontainer.json",
    ".devcontainer/go/Dockerfile",
    ".DevContainer/post-create.sh",
  ])("protects %s", (path) => {
    expect(defaultPathReason(path)).toBe("a dev container recipe");
  });

  it("names the recipe in the protected detail", () => {
    const detail = protectedDetail(
      [{ filename: ".devcontainer/devcontainer.json", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-a\n+b" }],
      [],
    );
    expect(detail).toBe("a dev container recipe (.devcontainer/devcontainer.json)");
  });

  it.each(["src/index.ts", "docs/devcontainer-notes.md", "docs/devcontainer.json.md"])("leaves %s unprotected", (path) => {
    expect(defaultPathReason(path)).toBeNull();
  });
});
