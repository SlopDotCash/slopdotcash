// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "../src/git/bytes.ts";
import { mergeResolutionLineCounts, mergeResolutionMatches } from "../src/git/lineCounts.ts";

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
});

describe("mergeResolutionMatches", () => {
  const resolution = (commitSha: string, parents: string[]) => ({
    commitSha,
    parents,
    gitVersion: "git version 2.56.0",
    automaticTree: oid("d"),
    resolvedTree: oid("d"),
    hadConflicts: false,
    patch: "",
    patchSha256: sha256Of(""),
    paths: [],
  });

  it('matches only a commit and parents named by object ids (spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier")', () => {
    assert.deepStrictEqual(
      {
        named: mergeResolutionMatches(resolution(oid("a"), [oid("b"), oid("c")]), commit),
        commitNotAnOid: mergeResolutionMatches(resolution("merge", [oid("b"), oid("c")]), { sha: "merge", parents: commit.parents }),
        parentsNotOids: mergeResolutionMatches(resolution(oid("a"), ["left", "right"]), { sha: oid("a"), parents: [{ sha: "left" }, { sha: "right" }] }),
      },
      { named: true, commitNotAnOid: false, parentsNotOids: false },
    );
  });
});
