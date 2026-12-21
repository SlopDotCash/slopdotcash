// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { defaultPathReason, protectedDetail } from "../src/ready/protectedPaths.ts";

describe("a git hook definition is a protected path", () => {
  it.each([
    ".husky/pre-commit",
    ".husky/pre-push",
    "apps/api/.husky/commit-msg",
    ".Husky/pre-commit",
    ".husky/_/husky.sh",
    ".githooks/pre-commit",
    "apps/api/.githooks/pre-push",
  ])("protects %s", (path) => {
    expect(defaultPathReason(path)).toBe("a git hook definition");
  });

  it.each(["docs/husky-notes.md", "src/husky.ts", ".huskyrc-notes.md", "docs/githooks-notes.md"])("leaves %s unprotected", (path) => {
    expect(defaultPathReason(path)).toBeNull();
  });

  it("names the hook in the protected detail", () => {
    const detail = protectedDetail(
      [{ filename: ".husky/pre-commit", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@" }],
      [],
    );
    expect(detail).toBe("a git hook definition (.husky/pre-commit)");
  });
});
