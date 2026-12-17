// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "@effect/vitest";
import { referencedPath } from "../src/scanner/review/coverage.ts";

describe("referencedPath", () => {
  it("reads the same path however its part and line suffixes are combined", () => {
    assert.strictEqual(referencedPath("src/foo.ts#part-1-of-2#L10"), "src/foo.ts");
    assert.strictEqual(referencedPath("src/foo.ts#L10#part-1-of-2"), "src/foo.ts");
    assert.strictEqual(referencedPath("src/foo.ts#signals:10:5"), "src/foo.ts");
    assert.strictEqual(referencedPath("src/foo.ts:10#signals"), "src/foo.ts");
    assert.strictEqual(referencedPath("./src/foo.ts#part-2-of-3#L10-L20"), "src/foo.ts");
  });

  it("keeps the references it already read", () => {
    assert.strictEqual(referencedPath("src/foo.ts"), "src/foo.ts");
    assert.strictEqual(referencedPath("src/foo.ts#L10"), "src/foo.ts");
    assert.strictEqual(referencedPath("/slop-scan/coverage#L1"), "/slop-scan/coverage");
    assert.strictEqual(referencedPath("https://example.com/src/foo.ts#L10"), "https://example.com/src/foo.ts#L10");
  });
});
