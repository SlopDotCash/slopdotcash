// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "@effect/vitest";
import { referencedPath } from "../src/scanner/review/coverage.ts";

describe("referencedPath", () => {
  it('normalises dot segments, duplicate slashes and backslashes so variant spellings resolve to the supplied path (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
    assert.deepStrictEqual(
      [
        "src/foo.ts",
        "./src/foo.ts",
        "src/./foo.ts",
        "src/sub/../foo.ts",
        "src//foo.ts",
        "src\\foo.ts",
        "src/foo.ts:12",
        "src/foo.ts#L12",
        "../outside.ts",
        "src/../../outside.ts",
        "\\slop-scan\\symlink\\CLAUDE.md",
        "/slop-scan//symlink/./CLAUDE.md",
        "/slop-scan/../src/foo.ts",
      ].map(referencedPath),
      [
        "src/foo.ts",
        "src/foo.ts",
        "src/foo.ts",
        "src/foo.ts",
        "src/foo.ts",
        "src/foo.ts",
        "src/foo.ts",
        "src/foo.ts",
        "../outside.ts",
        "../outside.ts",
        "/slop-scan/symlink/CLAUDE.md",
        "/slop-scan/symlink/CLAUDE.md",
        "/src/foo.ts",
      ],
    );
  });
});
