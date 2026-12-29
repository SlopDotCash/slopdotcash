// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "../src/git/bytes.ts";
import { mergeResolutionLineCounts } from "../src/git/lineCounts.ts";

const oid = (character: string) => character.repeat(40);
const commit = { sha: oid("a"), parents: [{ sha: oid("b") }, { sha: oid("c") }] };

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
  it('counts a binary, mode-only and empty-file section as zero lines instead of dropping every file in the resolution (spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier")', () => {
    const patch = [
      "diff --git a/witness.txt b/witness.txt",
      `index ${oid("1")}..${oid("2")} 100644`,
      "--- a/witness.txt",
      "+++ b/witness.txt",
      "@@ -1 +1 @@",
      "-old",
      "+new",
      "diff --git a/bin.dat b/bin.dat",
      `index ${oid("3")}..${oid("4")} 100644`,
      "GIT binary patch",
      "literal 16",
      "Xcmc~u&B@7UD9<m-Nij7ux3B~NF{=eo",
      "",
      "literal 15",
      "Wcmc~u&B@7UD9<m-Nij4sHUR)EGX)0#",
      "",
      "diff --git a/script.sh b/script.sh",
      "old mode 100644",
      "new mode 100755",
      "diff --git a/empty.txt b/empty.txt",
      "new file mode 100644",
      `index ${oid("0")}..e69de29bb2d1d6434b8b29ae775ad8c2e48c5391`,
      "",
    ].join("\n");
    assert.deepStrictEqual(countedPatch(patch, ["witness.txt", "bin.dat", "script.sh", "empty.txt"]), [
      { path: "witness.txt", additions: 1, deletions: 1 },
      { path: "bin.dat", additions: 0, deletions: 0 },
      { path: "script.sh", additions: 0, deletions: 0 },
      { path: "empty.txt", additions: 0, deletions: 0 },
    ]);
    assert.deepStrictEqual(countedPatch(patch.replace("a/bin.dat b/bin.dat", "a/other.dat b/other.dat"), ["witness.txt", "bin.dat", "script.sh", "empty.txt"]), null);
  });
  it('refuses forged zero-line sections: binary without index or payload, garbage payload, non-empty new file, unchanged mode (spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier")', () => {
    const forged = (section: ReadonlyArray<string>) =>
      countedPatch(["diff --git a/bin.dat b/bin.dat", ...section, ""].join("\n"), ["bin.dat"]);
    assert.deepStrictEqual(
      {
        binaryNoIndex: forged(["GIT binary patch", "literal 16", "Xcmc~u&B@7UD9<m-Nij7ux3B~NF{=eo", ""]),
        binaryNoPayload: forged([`index ${oid("3")}..${oid("4")} 100644`, "GIT binary patch"]),
        binaryGarbagePayload: forged([`index ${oid("3")}..${oid("4")} 100644`, "GIT binary patch", "literal 999", "garbage", ""]),
        newFileNonEmpty: forged(["new file mode 100644", `index ${oid("0")}..${oid("1")}`]),
        deletedFileNonEmpty: forged(["deleted file mode 100644", `index ${oid("1")}..${oid("0")}`]),
        modeUnchanged: forged(["old mode 100644", "new mode 100644"]),
        emptyFile: forged(["new file mode 100644", "index 0000000..e69de29"]),
        modeChanged: forged(["old mode 100644", "new mode 100755"]),
      },
      {
        binaryNoIndex: null,
        binaryNoPayload: null,
        binaryGarbagePayload: null,
        newFileNonEmpty: null,
        deletedFileNonEmpty: null,
        modeUnchanged: null,
        emptyFile: [{ path: "bin.dat", additions: 0, deletions: 0 }],
        modeChanged: [{ path: "bin.dat", additions: 0, deletions: 0 }],
      },
    );
  });
});
