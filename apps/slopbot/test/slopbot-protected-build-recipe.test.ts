import { describe, expect, it } from "vitest";
import { defaultPathReason, protectedDetail } from "../src/ready/protectedPaths.ts";

describe("a build recipe is a protected path (spec/slopbot/readyLabel.md, \"A changed file is protected when it is deleted, on a default or owner path, or has no text diff\")", () => {
  it.each([
    "Makefile",
    "apps/api/GNUmakefile",
    "justfile",
    ".justfile",
    "apps/api/.JUSTFILE",
    "Rakefile",
    "CMakeLists.txt",
    "meson.build",
    "Earthfile",
  ])("protects %s", (path) => {
    expect(defaultPathReason(path)).toBe("a build recipe");
  });

  it("names the recipe in the protected detail", () => {
    const detail = protectedDetail(
      [{ filename: "Makefile", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-a\n+b" }],
      [],
    );
    expect(detail).toBe("a build recipe (Makefile)");
  });

  it.each(["src/index.ts", "docs/makefile-notes.md", "docs/justfile-guide.md"])("leaves %s unprotected", (path) => {
    expect(defaultPathReason(path)).toBeNull();
  });
});
