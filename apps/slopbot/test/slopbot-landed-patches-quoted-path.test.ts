// spec/slopbot/landedSize.md, "Generated, vendored, data and binary files are listed and never read"
import { describe, expect, it } from "vitest";
import { patchesByPath } from "../src/value/landed/source.ts";

describe("patchesByPath with git C-quoted paths", () => {
  it("keys patches by the real path when git quotes tab, quote, or newline in the name", () => {
    const diff = [
      'diff --git "a/a\tb.ts" "b/a\tb.ts"',
      '--- "a/a\tb.ts"',
      '+++ "b/a\tb.ts"',
      "@@ -1 +1 @@",
      "-one",
      "+two",
      'diff --git "a/say \"hi\".ts" "b/say \"hi\".ts"',
      '--- "a/say \"hi\".ts"\t',
      '+++ "b/say \"hi\".ts"\t',
      "@@ -1 +1 @@",
      "-one",
      "+two",
      "diff --git a/normal.ts b/normal.ts",
      "--- a/normal.ts",
      "+++ b/normal.ts",
      "@@ -1 +1 @@",
      "-one",
      "+two",
      'diff --git "a/gone\nname.ts" "b/gone\nname.ts"',
      '--- "a/gone\nname.ts"',
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-one",
      "",
    ].join("\n");
    const patches = patchesByPath(diff);
    expect([...patches.keys()]).toEqual(["a\tb.ts", 'say "hi".ts', "normal.ts", "gone\nname.ts"]);
    expect(patches.get("a\tb.ts")).toContain("+two");
    expect(patches.get("gone\nname.ts")).toContain("-one");
  });

  it("refuses octal escapes above a byte and invalid UTF-8 instead of keying a wrapped path", () => {
    const diff = [
      'diff --git "a/bad\\400name.ts" "b/bad\\400name.ts"',
      '--- "a/bad\\400name.ts"',
      '+++ "b/bad\\400name.ts"',
      "@@ -1 +1 @@",
      "-one",
      "+two",
      'diff --git "a/bad\\377name.ts" "b/bad\\377name.ts"',
      '--- "a/bad\\377name.ts"',
      '+++ "b/bad\\377name.ts"',
      "@@ -1 +1 @@",
      "-one",
      "+two",
      "",
    ].join("\n");
    expect([...patchesByPath(diff).keys()]).toEqual([]);
  });
});
