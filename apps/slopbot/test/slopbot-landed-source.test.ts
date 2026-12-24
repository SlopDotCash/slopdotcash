import { describe, expect, it } from "vitest";
import { patchesByPath } from "../src/value/landed/source.ts";

describe('slopbot landed patch paths (spec/slopbot/landedSize.md, "Story: Size a merge from what landed")', () => {
  it("keys patches by the real path when git C-quotes the diff header", () => {
    const tab = patchesByPath(
      'diff --git "a/weird\\tname.ts" "b/weird\\tname.ts"\n--- "a/weird\\tname.ts"\n+++ "b/weird\\tname.ts"\n@@ -1 +1 @@\n-old\n+new',
    );
    expect(tab.get("weird\tname.ts")).toBe("@@ -1 +1 @@\n-old\n+new");

    const newline = patchesByPath(
      'diff --git "a/a\\nb.ts" "b/a\\nb.ts"\n--- "a/a\\nb.ts"\n+++ "b/a\\nb.ts"\n@@ -1 +1 @@\n-x\n+y',
    );
    expect([...newline.keys()]).toEqual(["a\nb.ts"]);
  });

  it("falls back to the quoted a-side for a deleted file and leaves plain paths unchanged", () => {
    const deleted = patchesByPath(
      'diff --git "a/gone\\"q.ts" "b/gone\\"q.ts"\n--- "a/gone\\"q.ts"\n+++ /dev/null\n@@ -1 +0,0 @@\n-x',
    );
    expect([...deleted.keys()]).toEqual(['gone"q.ts']);

    const plain = patchesByPath(
      "diff --git a/src/x.ts b/src/x.ts\n--- a/src/x.ts\n+++ b/src/x.ts\n@@ -1 +1 @@\n-a\n+b",
    );
    expect(plain.get("src/x.ts")).toBe("@@ -1 +1 @@\n-a\n+b");
  });
});
