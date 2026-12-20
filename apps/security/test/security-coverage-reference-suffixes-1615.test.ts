// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { referencedPath } from "../src/scanner/review/coverage.ts";

describe("referencedPath combined suffixes", () => {
  it("strips a part suffix followed by a line anchor", () => {
    expect(referencedPath("src/file.ts#part-1-of-2#L10")).toBe("src/file.ts");
  });
  it("strips a signals suffix followed by a line range", () => {
    expect(referencedPath("src/file.ts#signals#L10-L12")).toBe("src/file.ts");
  });
  it("keeps stripping each suffix form on its own", () => {
    expect(referencedPath("src/file.ts#part-1-of-2")).toBe("src/file.ts");
    expect(referencedPath("src/file.ts#signals")).toBe("src/file.ts");
    expect(referencedPath("src/file.ts#L10")).toBe("src/file.ts");
    expect(referencedPath("src/file.ts:10:5")).toBe("src/file.ts");
  });
  it("leaves a plain path unchanged", () => {
    expect(referencedPath("src/file.ts")).toBe("src/file.ts");
  });
});
