// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { referencedPath } from "../src/scanner/review/coverage.ts";

describe("referencedPath", () => {
  it('names the inventory path a citation points at, however its segments are spelled (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
    expect(referencedPath("src/foo.ts")).toBe("src/foo.ts");
    expect(referencedPath("./src/foo.ts")).toBe("src/foo.ts");
    expect(referencedPath("src/./foo.ts")).toBe("src/foo.ts");
    expect(referencedPath("src//foo.ts")).toBe("src/foo.ts");
    expect(referencedPath("src/bar/../foo.ts")).toBe("src/foo.ts");
    expect(referencedPath("../foo.ts")).toBe("../foo.ts");
    expect(referencedPath("src/foo.ts#L10C5-L20C10")).toBe("src/foo.ts");
    expect(referencedPath("src/foo.ts#L10-L20")).toBe("src/foo.ts");
    expect(referencedPath("/slop-scan/src/foo.ts")).toBe("/slop-scan/src/foo.ts");
  });
});
