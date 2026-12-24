import { describe, expect, it } from "vitest";
import { patchesByPath } from "../src/value/landed/source.ts";

describe("patchesByPath with C-quoted diff paths", () => {
  it("keys a quoted non-ASCII path by its decoded name", () => {
    const diff = [
      "diff --git a/plain.ts b/plain.ts",
      "--- a/plain.ts",
      "+++ b/plain.ts",
      "@@ -1 +1 @@",
      "-before",
      "+after",
      'diff --git "a/caf\\303\\251.ts" "b/caf\\303\\251.ts"',
      '--- "a/caf\\303\\251.ts"',
      '+++ "b/caf\\303\\251.ts"',
      "@@ -1 +1 @@",
      "-avant",
      "+apres",
      "",
    ].join("\n");
    const patches = patchesByPath(diff);
    expect([...patches.keys()]).toEqual(["plain.ts", "caf\u00e9.ts"]);
    expect(patches.get("caf\u00e9.ts")).toContain("+apres");
  });

  it("still falls back to the old path for a deleted file", () => {
    const diff = [
      "diff --git a/gone.ts b/gone.ts",
      "--- a/gone.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-before",
      "",
    ].join("\n");
    expect([...patchesByPath(diff).keys()]).toEqual(["gone.ts"]);
  });
});
