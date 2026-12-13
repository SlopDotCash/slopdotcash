// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "../src/git/bytes.ts";
import { mergeResolutionLineCounts } from "../src/git/lineCounts.ts";
import { openMemoryD1 } from "../src/sqliteD1.ts";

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

describe("openMemoryD1 batch (spec/slopbot/valueInference.md, \"Usage precedes retained output and explicit completion\")", () => {
  it("runs a batch inside an open transaction under a savepoint, keeping the outer work", async () => {
    const memory = openMemoryD1([{ file: "0001.sql", sql: "CREATE TABLE t (x INTEGER);" }]);
    try {
      await memory.database.exec("BEGIN");
      await memory.database.prepare("INSERT INTO t VALUES (1)").run();
      await memory.database.batch([memory.database.prepare("INSERT INTO t VALUES (2)")]);
      const rows = await memory.database.prepare("SELECT x FROM t ORDER BY x").all();
      assert.deepStrictEqual(rows.results, [{ x: 1 }, { x: 2 }]);
      await memory.database.exec("ROLLBACK");
    } finally {
      memory.close();
    }
  });

  it("a failing batch inside an open transaction keeps the outer work and drops its own", async () => {
    const memory = openMemoryD1([{ file: "0001.sql", sql: "CREATE TABLE t (x INTEGER PRIMARY KEY);" }]);
    try {
      await memory.database.exec("BEGIN");
      await memory.database.prepare("INSERT INTO t VALUES (1)").run();
      let failed = false;
      try {
        await memory.database.batch([
          memory.database.prepare("INSERT INTO t VALUES (2)"),
          memory.database.prepare("INSERT INTO t VALUES (2)"),
        ]);
      } catch {
        failed = true;
      }
      assert.strictEqual(failed, true);
      const rows = await memory.database.prepare("SELECT x FROM t ORDER BY x").all();
      assert.deepStrictEqual(rows.results, [{ x: 1 }]);
      await memory.database.exec("ROLLBACK");
      const after = await memory.database.prepare("SELECT x FROM t").all();
      assert.deepStrictEqual(after.results, []);
    } finally {
      memory.close();
    }
  });
});
