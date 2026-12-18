// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "../src/git/bytes.ts";
import { mergeResolutionLineCounts } from "../src/git/lineCounts.ts";

const oid = (character: string) => character.repeat(40);
const commit = { sha: oid("a"), parents: [{ sha: oid("b") }, { sha: oid("c") }] };

function section(path: string, header = `a/${path} b/${path}`, hunk = "@@ -1 +1 @@\n-old\n+new\n") {
  return `diff --git ${header}\nindex ${oid("1")}..${oid("2")} 100644\n--- a/${path}\n+++ b/${path}\n${hunk}`;
}

function counted(patch: string, paths: string[]) {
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

describe("mergeResolutionLineCounts section grammar", () => {
  it("binds each automatic section to its path, order and canonical hunk grammar", () => {
    const one = section("witness.txt");
    const two = section("other.txt");
    assert.deepStrictEqual(counted(one, ["witness.txt"]), [{ path: "witness.txt", additions: 1, deletions: 1 }]);
    assert.deepStrictEqual(counted(one + two, ["witness.txt", "other.txt"]), [
      { path: "witness.txt", additions: 1, deletions: 1 },
      { path: "other.txt", additions: 1, deletions: 1 },
    ]);
    // The diff --git header names a different file than the ---/+++ pair.
    assert.strictEqual(counted(section("witness.txt", "a/elsewhere.txt b/elsewhere.txt"), ["witness.txt"]), null);
    // Sections out of paths order.
    assert.strictEqual(counted(two + one, ["witness.txt", "other.txt"]), null);
    // Non-canonical hunk numbers and glued context.
    assert.strictEqual(counted(section("witness.txt", undefined, "@@ -01 +1 @@\n-old\n+new\n"), ["witness.txt"]), null);
    assert.strictEqual(counted(section("witness.txt", undefined, "@@ -1,01 +1 @@\n-old\n+new\n"), ["witness.txt"]), null);
    assert.strictEqual(counted(section("witness.txt", undefined, "@@ -1 +1 @@garbage\n-old\n+new\n"), ["witness.txt"]), null);
    assert.deepStrictEqual(counted(section("witness.txt", undefined, "@@ -1 +1 @@ context\n-old\n+new\n"), ["witness.txt"]), [
      { path: "witness.txt", additions: 1, deletions: 1 },
    ]);
    // Unterminated patch.
    assert.strictEqual(counted(one.slice(0, -1), ["witness.txt"]), null);
  });
});
