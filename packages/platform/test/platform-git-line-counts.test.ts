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

function countedPatch(patch: string, paths: ReadonlyArray<string>) {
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
      paths,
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

  it('counts a binary, mode-only, or empty-file section of a two-parent resolution as zero lines instead of refusing the whole patch (spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier")', () => {
    const text = `diff --git a/witness.txt b/witness.txt\nindex ${oid("1")}..${oid("2")} 100644\n--- a/witness.txt\n+++ b/witness.txt\n@@ -1 +1 @@\n-old\n+new\n`;
    const binary = `diff --git a/b.bin b/b.bin\nindex ${oid("3")}..${oid("4")} 100644\nGIT binary patch\nliteral 4\nLcmZQzW?=;Y02%-d\n\nliteral 3\nKcmZQzWC8#H2LJ>B\n\n`;
    const modeOnly = "diff --git a/run.sh b/run.sh\nold mode 100644\nnew mode 100755\n";
    const emptyAdded = `diff --git a/empty.txt b/empty.txt\nnew file mode 100644\nindex ${oid("0")}..e69de29bb2d1d6434b8b29ae775ad8c2e48c5391\n`;
    const paths = ["witness.txt", "b.bin", "run.sh", "empty.txt"];
    assert.deepStrictEqual(
      {
        mixed: countedPatch(text + binary + modeOnly + emptyAdded, paths),
        unlistedModeOnly: countedPatch(modeOnly, ["witness.txt"]),
        sameMode: countedPatch("diff --git a/run.sh b/run.sh\nold mode 100644\nnew mode 100644\n", ["run.sh"]),
        textAddedWithoutHunks: countedPatch(
          `diff --git a/empty.txt b/empty.txt\nnew file mode 100644\nindex ${oid("0")}..${oid("5")}\n`,
          ["empty.txt"],
        ),
      },
      {
        mixed: [
          { path: "witness.txt", additions: 1, deletions: 1 },
          { path: "b.bin", additions: 0, deletions: 0 },
          { path: "run.sh", additions: 0, deletions: 0 },
          { path: "empty.txt", additions: 0, deletions: 0 },
        ],
        unlistedModeOnly: null,
        sameMode: null,
        textAddedWithoutHunks: null,
      },
    );
  });
});
