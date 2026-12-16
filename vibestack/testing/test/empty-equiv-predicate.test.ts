import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveEquivPredicate } from "../../compare.ts";

describe("resolveEquivPredicate", () => {
  it("refuses an empty predicate instead of building with one", () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-equiv-"));
    expect(() => resolveEquivPredicate("   ", cwd)).toThrow(/empty/);
    fs.writeFileSync(path.join(cwd, "equiv.txt"), "  \n");
    expect(() => resolveEquivPredicate("equiv.txt", cwd)).toThrow(/no predicate/);
    expect(resolveEquivPredicate(" v1 == v2 ", cwd)).toBe("v1 == v2");
    fs.writeFileSync(path.join(cwd, "equiv.txt"), "v1.n == v2.n\n");
    expect(resolveEquivPredicate("equiv.txt", cwd)).toBe("v1.n == v2.n");
    expect(resolveEquivPredicate(undefined, cwd)).toBeUndefined();
  });
});
