// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";
import { referencedPath } from "../src/scanner/review/coverage.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe('inventory item ids (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("does not collide a split file's part ids with a literal file named like a part", () => {
    const inspection = inspectRepository({
      files: [
        { path: "a.ts", bytes: utf8("x".repeat(300_000)) },
        { path: "a.ts#part-1-of-2", bytes: utf8("export const literal = 1;\n") },
        { path: "dir#1/b.ts", bytes: utf8("export const nested = 1;\n") },
        { path: "src/index.ts", bytes: utf8("export const ok = 1;\n") },
      ],
    });
    const ids = inspection.items.map((item) => item.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("a.ts#part-1-of-2");
    expect(ids).toContain("a.ts#part-2-of-2");
    expect(ids).toContain("/slop-scan/escaped/a.ts%23part-1-of-2");
    expect(ids).toContain("/slop-scan/escaped/dir%231%2Fb.ts");
    expect(ids).toContain("src/index.ts");
  });

  it("resolves escaped item ids back to their repository paths", () => {
    expect(referencedPath("/slop-scan/escaped/a.ts%23part-1-of-2")).toBe("a.ts#part-1-of-2");
    expect(referencedPath("/slop-scan/escaped/dir%231%2Fb.ts")).toBe("dir#1/b.ts");
    expect(referencedPath("/slop-scan/escaped/a.ts%23part-1-of-2#part-1-of-2")).toBe("a.ts#part-1-of-2");
    expect(referencedPath("/slop-scan/escaped/data.json%23signals#signals")).toBe("data.json#signals");
    expect(referencedPath("a.ts#part-1-of-2")).toBe("a.ts");
    expect(referencedPath("src/index.ts")).toBe("src/index.ts");
  });
});
