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
  it('binds an automatic section header and its pre-hunk lines to the counted file (spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier")', () => {
    const section = (first: string, extra = "") =>
      `diff --git ${first}\n${extra}index ${oid("1")}..${oid("2")} 100644\n--- a/witness.txt\n+++ b/witness.txt\n@@ -1 +1 @@\n-old\n+new\n`;
    const added =
      `diff --git a/new.txt b/new.txt\nnew file mode 100644\nindex ${oid("0")}..${oid("2")}\n--- /dev/null\n+++ b/new.txt\n@@ -0,0 +1 @@\n+new\n`;
    const deleted =
      `diff --git a/old.txt b/old.txt\ndeleted file mode 100644\nindex ${oid("1")}..${oid("0")}\n--- a/old.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-old\n`;
    const spaced =
      `diff --git a/my file.txt b/my file.txt\nindex ${oid("1")}..${oid("2")} 100644\n--- a/my file.txt\t\n+++ b/my file.txt\t\n@@ -1 +1 @@\n-old\n+new\n`;
    const modeChange = section("a/witness.txt b/witness.txt", "old mode 100644\nnew mode 100755\n");
    assert.deepStrictEqual(
      {
        clean: countedPatch(section("a/witness.txt b/witness.txt"), ["witness.txt"]),
        otherFiles: countedPatch(section("a/other.txt b/other.txt"), ["witness.txt"]),
        garbageHeader: countedPatch(section("GARBAGE"), ["witness.txt"]),
        preHunkGarbage: countedPatch(section("a/witness.txt b/witness.txt", "NOT A DIFF HEADER\n"), ["witness.txt"]),
        renameHeaders: countedPatch(
          section("a/witness.txt b/witness.txt", "similarity index 90%\nrename from secret.txt\nrename to witness.txt\n"),
          ["witness.txt"],
        ),
        secondOldHeader: countedPatch(section("a/witness.txt b/witness.txt", "--- a/other.txt\n"), ["witness.txt"]),
        added: countedPatch(added, ["new.txt"]),
        deleted: countedPatch(deleted, ["old.txt"]),
        spaced: countedPatch(spaced, ["my file.txt"]),
        modeChange: countedPatch(modeChange, ["witness.txt"]),
      },
      {
        clean: [{ path: "witness.txt", additions: 1, deletions: 1 }],
        otherFiles: null,
        garbageHeader: null,
        preHunkGarbage: null,
        renameHeaders: null,
        secondOldHeader: null,
        added: [{ path: "new.txt", additions: 1, deletions: 0 }],
        deleted: [{ path: "old.txt", additions: 0, deletions: 1 }],
        spaced: [{ path: "my file.txt", additions: 1, deletions: 1 }],
        modeChange: [{ path: "witness.txt", additions: 1, deletions: 1 }],
      },
    );
  });
});
