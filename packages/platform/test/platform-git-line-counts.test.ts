// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "../src/git/bytes.ts";
import { mergeResolutionLineCounts } from "../src/git/lineCounts.ts";

const oid = (character: string) => character.repeat(40);
const commit = { sha: oid("a"), parents: [{ sha: oid("b") }, { sha: oid("c") }] };

function counted(hunk: string) {
  const patch = `diff --git a/witness.txt b/witness.txt\nindex ${oid("1")}..${oid("2")} 100644\n--- a/witness.txt\n+++ b/witness.txt\n${hunk}`;
  return mergeResolutionLineCounts(
    {
      commitSha: oid("a"),
      parents: [oid("b"), oid("c")],
      gitVersion: "git version 2.56.0",
      automaticTree: oid("d"),
      resolvedTree: oid("e"),
      hadConflicts: false,
      patch,
      patchSha256: sha256Of(patch),
      paths: ["witness.txt"],
    },
    commit,
  );
}

describe("mergeResolutionLineCounts", () => {
  it('refuses a two-parent section with no added or deleted line, as the combined-parent counter already does (spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier")', () => {
    assert.deepStrictEqual(
      {
        contextOnly: counted("@@ -1 +1 @@\n unchanged\n"),
        emptyHunk: counted("@@ -1,0 +1,0 @@\n"),
        changed: counted("@@ -1 +1 @@\n-old\n+new\n"),
      },
      {
        contextOnly: null,
        emptyHunk: null,
        changed: [{ path: "witness.txt", additions: 1, deletions: 1 }],
      },
    );
  });

  it("counts the text files beside empty, binary, and mode-only sections instead of voiding the whole merge", () => {
    const text = `diff --git a/witness.txt b/witness.txt\nindex ${oid("1")}..${oid("2")} 100644\n--- a/witness.txt\n+++ b/witness.txt\n@@ -1 +1 @@\n-old\n+new\n`;
    const empty = `diff --git a/empty.txt b/empty.txt\nnew file mode 100644\nindex ${oid("0")}..${oid("3")}\n`;
    const binary = `diff --git a/logo.png b/logo.png\nindex ${oid("4")}..${oid("5")} 100644\nGIT binary patch\nliteral 3\nKcmZQzU|?vv\n\nliteral 0\nHcmV@<O00001\n\n`;
    const modeOnly = `diff --git a/run.sh b/run.sh\nold mode 100644\nnew mode 100755\n`;
    const patch = text + empty + binary + modeOnly;
    const counts = mergeResolutionLineCounts(
      {
        commitSha: oid("a"),
        parents: [oid("b"), oid("c")],
        gitVersion: "git version 2.56.0",
        automaticTree: oid("d"),
        resolvedTree: oid("e"),
        hadConflicts: false,
        patch,
        patchSha256: sha256Of(patch),
        paths: ["witness.txt", "empty.txt", "logo.png", "run.sh"],
      },
      commit,
    );
    assert.deepStrictEqual(counts, [{ path: "witness.txt", additions: 1, deletions: 1 }]);
  });
});
