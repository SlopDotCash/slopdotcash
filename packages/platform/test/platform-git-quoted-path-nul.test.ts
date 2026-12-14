// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { decodeGitQuotedPath } from "../src/git/lineCounts.ts";

describe("git quoted path", () => {
  it("decodes no git path carrying a NUL byte", () => {
    expect(decodeGitQuotedPath("src/index.ts")).toBe("src/index.ts");
    expect(decodeGitQuotedPath('"src/a\\tb.ts"')).toBe("src/a\tb.ts");
    expect(decodeGitQuotedPath('"a\\000b"')).toBeNull();
    expect(decodeGitQuotedPath("a\u0000b")).toBeNull();
    expect(decodeGitQuotedPath("a\u001fb")).toBeNull();
  });
});
