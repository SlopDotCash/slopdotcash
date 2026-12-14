// spec/points/authorship.md, "A fresh unassessed implementation is held when its acceptance repeats rewarded work or has no commit census"
import { describe, expect, it } from "vitest";
import { parseArchivePatch } from "../src/corrections/reviewed/replay/archiveSignedEdits.ts";

const index = `index ${"a".repeat(40)}..${"b".repeat(40)} 100644`;
const patch = (head: string, before: string, after: string) =>
  `${head}\n${index}\n--- ${before}\n+++ ${after}\n@@ -1 +1 @@\n-one\n+two\n`;
const plain = (path: string) =>
  patch(`diff --git a/${path} b/${path}`, `a/${path}${path.includes(" ") ? "\t" : ""}`, `b/${path}${path.includes(" ") ? "\t" : ""}`);

describe("archived patch paths", () => {
  it("reads every path form git prints for an unchanged name", () => {
    const paths = [
      "src/page.tsx",
      "src/[id]/page.tsx",
      "my file.txt",
      "c++.cpp",
      "a+b.txt",
      "(group)/page.tsx",
      "100%.txt",
      "x~1.txt",
      "a=b.txt",
      "a,b.txt",
      "#hash.txt",
      "a:b.txt",
      "a{b}.txt",
      "dir with space/[slug]/+page.svelte",
    ];
    for (const path of paths) {
      const parsed = parseArchivePatch(plain(path));
      expect([...parsed.values()].map((file) => [file.path, file.supported, file.edits.length])).toEqual([[path, true, 1]]);
    }
    const quoted = [
      ["café.txt", '"a/caf\\303\\251.txt"', '"b/caf\\303\\251.txt"'],
      ['a"b.txt', '"a/a\\"b.txt"', '"b/a\\"b.txt"'],
      ["a\\b.txt", '"a/a\\\\b.txt"', '"b/a\\\\b.txt"'],
      ["\U0001F600.txt", '"a/\U0001F600.txt"', '"b/\U0001F600.txt"'],
    ] as const;
    for (const [path, before, after] of quoted) {
      const parsed = parseArchivePatch(patch(`diff --git ${before} ${after}`, before, after));
      expect([...parsed.keys()]).toEqual([path]);
    }
    const created = `diff --git a/new [id].tsx b/new [id].tsx\nnew file mode 100644\n${index}\n--- /dev/null\n+++ b/new [id].tsx\t\n@@ -0,0 +1 @@\n+two\n`;
    expect([...parseArchivePatch(created).keys()]).toEqual(["new [id].tsx"]);
    const deleted = `diff --git a/gone [id].tsx b/gone [id].tsx\ndeleted file mode 100644\n${index}\n--- a/gone [id].tsx\t\n+++ /dev/null\n@@ -1 +0,0 @@\n-one\n`;
    expect([...parseArchivePatch(deleted).keys()]).toEqual(["gone [id].tsx"]);
  });

  it("refuses a header that names another path or no repository path", () => {
    const refused = [
      patch("diff --git a/src/[id]/page.tsx b/src/[id]/page.tsx", "a/src/other.tsx", "b/src/[id]/page.tsx"),
      patch("diff --git a/old.txt b/new.txt", "a/old.txt", "b/new.txt"),
      patch("diff --git a/../evil.txt b/../evil.txt", "a/../evil.txt", "b/../evil.txt"),
      patch("diff --git a//etc/passwd b//etc/passwd", "a//etc/passwd", "b//etc/passwd"),
      patch('diff --git "a/\\303.txt" "b/\\303.txt"', '"a/\\303.txt"', '"b/\\303.txt"'),
      patch('diff --git "a/x\\qy.txt" "b/x\\qy.txt"', '"a/x\\qy.txt"', '"b/x\\qy.txt"'),
      patch('diff --git "a/caf\\303\\251.txt" "b/other.txt"', '"a/caf\\303\\251.txt"', '"b/other.txt"'),
      patch("diff --git a/x\u0001y.txt b/x\u0001y.txt", "a/x\u0001y.txt", "b/x\u0001y.txt"),
    ];
    for (const raw of refused) expect(() => parseArchivePatch(raw)).toThrow("unsupported native patch");
  });
});
