import { describe, expect, test } from "vitest";
import { decodeGitQuotedPath } from "../src/git/lineCounts.ts";

describe("decodeGitQuotedPath NUL escape", () => {
  test("a quoted path whose octal escape decodes to a NUL is refused", () => {
    expect(decodeGitQuotedPath('"a/\\000"')).toBeNull();
    expect(decodeGitQuotedPath('"\\000"')).toBeNull();
    expect(decodeGitQuotedPath('"a\\\"b"')).toBe('a"b');
    expect(decodeGitQuotedPath("plain/path.ts")).toBe("plain/path.ts");
  });
});
