// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "../src/git/bytes.ts";
import { mergeResolutionLineCounts } from "../src/git/lineCounts.ts";
import { workerOptions } from "../src/testing.ts";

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

describe("workerOptions D1 binding names", () => {
  it("refuses one binding name naming two databases across the main and extra workers instead of migrating only the last", () => {
    assert.throws(
      () => workerOptions({ module: "export default {};", d1: { DB: "db-one" }, workers: { SVC: { name: "extra", module: "export default {};", d1: { DB: "db-two" } } } }, []),
      /D1 binding DB names both db-one and db-two/u,
    );
    assert.throws(
      () => workerOptions({ module: "export default {};", workers: { SVC: { name: "svc", module: "export default {};", d1: { DB: "db-two" } }, API: { name: "api", module: "export default {};", d1: { DB: "db-three" } } } }, []),
      /D1 binding DB names both db-two and db-three/u,
    );
    const shared = workerOptions({ module: "export default {};", d1: { DB: "db-one" }, workers: { SVC: { name: "extra", module: "export default {};", d1: { DB: "db-one" } } } }, []);
    assert.strictEqual(shared.workers.length, 3);
    const migrator = shared.workers[shared.workers.length - 1] as unknown as { readonly config: { readonly env: unknown } };
    assert.deepStrictEqual(migrator.config.env, { DB: { type: "d1", id: "db-one", name: "db-one" } });
  });
});
