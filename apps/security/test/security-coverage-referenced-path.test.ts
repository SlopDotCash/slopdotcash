import { assert, describe, it } from "@effect/vitest";
import { referencedPath } from "../src/scanner/review/coverage.ts";

describe("coverage referencedPath", () => {
  it('canonicalises part/signals and line locators in either order to the supplied file (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
    assert.deepStrictEqual(
      {
        part: referencedPath("src/a.ts#part-1-of-2"),
        lineBeforePart: referencedPath("src/a.ts:10#part-1-of-2"),
        lineAfterPart: referencedPath("src/a.ts#part-1-of-2:10"),
        hashLineAfterSignals: referencedPath("src/a.ts#signals#L10"),
        rangeAfterPart: referencedPath("src/a.ts#part-1-of-2#L10-L20"),
        lineAfterSignals: referencedPath("src/a.ts#signals:10"),
        plain: referencedPath("src/a.ts"),
        url: referencedPath("https://example.com/src/a.ts#part-1-of-2:10"),
      },
      {
        part: "src/a.ts",
        lineBeforePart: "src/a.ts",
        lineAfterPart: "src/a.ts",
        hashLineAfterSignals: "src/a.ts",
        rangeAfterPart: "src/a.ts",
        lineAfterSignals: "src/a.ts",
        plain: "src/a.ts",
        url: "https://example.com/src/a.ts#part-1-of-2:10",
      },
    );
  });
});
