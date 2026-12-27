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

describe("mergeResolutionLineCounts hunk ranges", () => {
  it('refuses a hunk range git would never print, with a leading zero (spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier")', () => {
    assert.deepStrictEqual(
      {
        leadingZeroStart: counted("@@ -01 +1 @@\n-old\n+new\n"),
        leadingZeroCount: counted("@@ -1,01 +1 @@\n-old\n+new\n"),
        leadingZeroNewStart: counted("@@ -1 +01 @@\n-old\n+new\n"),
        canonical: counted("@@ -1 +1 @@\n-old\n+new\n"),
        zeroCount: counted("@@ -0,0 +1 @@\n+new\n"),
      },
      {
        leadingZeroStart: null,
        leadingZeroCount: null,
        leadingZeroNewStart: null,
        canonical: [{ path: "witness.txt", additions: 1, deletions: 1 }],
        zeroCount: [{ path: "witness.txt", additions: 1, deletions: 0 }],
      },
    );
  });
});
