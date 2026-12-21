// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "@effect/vitest";
import { referencedPath } from "../src/scanner/review/coverage.ts";

describe("referencedPath", () => {
  it('names the same file when a part reference also carries a line anchor (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
    assert.strictEqual(referencedPath("src/app.ts#part-2-of-3#L40"), "src/app.ts");
    assert.strictEqual(referencedPath("src/app.ts#signals:40"), "src/app.ts");
    assert.strictEqual(referencedPath("src/app.ts#L40-L52#part-1-of-2"), "src/app.ts");
  });

  it("still names plain, part, signals and line references as before", () => {
    assert.strictEqual(referencedPath("src/app.ts"), "src/app.ts");
    assert.strictEqual(referencedPath("./src/app.ts#part-1-of-2"), "src/app.ts");
    assert.strictEqual(referencedPath("src/app.ts#signals"), "src/app.ts");
    assert.strictEqual(referencedPath("src/app.ts#L40"), "src/app.ts");
    assert.strictEqual(referencedPath("https://example.com/src/app.ts#L40"), "https://example.com/src/app.ts#L40");
  });
});
