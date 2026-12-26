// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "../src/git/bytes.ts";
import { mergeResolutionLineCounts } from "../src/git/lineCounts.ts";

const oid = (character: string) => character.repeat(40);
const commit = { sha: oid("a"), parents: [{ sha: oid("b") }, { sha: oid("c") }] };

function counted(path: string, header: string, side: string) {
  const patch = `diff --git ${header}\nindex ${oid("1")}..${oid("2")} 100644\n--- ${side}\n+++ ${side.replace("a/", "b/")}\n@@ -1 +1 @@\n-old\n+new\n`;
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
      paths: [path],
    },
    commit,
  );
}

describe("mergeResolutionLineCounts", () => {
  it('refuses a two-parent section whose diff --git header names another file, as the combined-parent counter already refuses a mismatched header (spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier")', () => {
    assert.deepStrictEqual(
      {
        matching: counted("witness.txt", "a/witness.txt b/witness.txt", "a/witness.txt"),
        otherFile: counted("witness.txt", "a/other.txt b/other.txt", "a/witness.txt"),
        swapped: counted("witness.txt", "b/witness.txt a/witness.txt", "a/witness.txt"),
        garbage: counted("witness.txt", "nonsense", "a/witness.txt"),
        quoted: counted("café.ts", '"a/caf\\303\\251.ts" "b/caf\\303\\251.ts"', '"a/caf\\303\\251.ts"'),
        unquoted: counted("café.ts", "a/café.ts b/café.ts", '"a/caf\\303\\251.ts"'),
      },
      {
        matching: [{ path: "witness.txt", additions: 1, deletions: 1 }],
        otherFile: null,
        swapped: null,
        garbage: null,
        quoted: [{ path: "café.ts", additions: 1, deletions: 1 }],
        unquoted: null,
      },
    );
  });
});
