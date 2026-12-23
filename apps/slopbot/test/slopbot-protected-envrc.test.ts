// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { defaultPathReason, protectedDetail } from "../src/ready/protectedPaths.ts";

describe("a direnv environment file is a protected path", () => {
  it.each([".envrc", "apps/api/.envrc", "services/worker/.envrc"])("protects %s", (path) => {
    expect(defaultPathReason(path)).toBe("a direnv environment file");
  });

  it.each([".envrc.example", "docs/envrc-notes.md", "src/envrc.ts", "my.envrc"])("leaves %s unprotected", (path) => {
    expect(defaultPathReason(path)).toBeNull();
  });

  it("names the file in the protected detail", () => {
    const detail = protectedDetail(
      [{ filename: ".envrc", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@" }],
      [],
    );
    expect(detail).toBe("a direnv environment file (.envrc)");
  });
});
