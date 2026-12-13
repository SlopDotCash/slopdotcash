// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "../src/git/bytes.ts";
import { mergeResolutionLineCounts } from "../src/git/lineCounts.ts";
import { githubFake } from "../src/testing/github.ts";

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

describe("GitHub fake review and merge enums", () => {
  it('refuses an invalid review event or merge_method instead of creating a pending review or a merge commit (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900022, login: "maintainer" });
    fake.world.addUser({ id: 900023, login: "contributor" });
    fake.world.addRepo({ id: 4022, owner: "maintainer", name: "app" });
    fake.world.addPull({ repo: "maintainer/app", number: 1, author: "contributor" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const review = await fake.fetch("https://api.github.com/repos/maintainer/app/pulls/1/reviews", { method: "POST", headers, body: JSON.stringify({ event: "APPROVED", body: "looks good" }) });
    assert.strictEqual(review.status, 422);
    const reviews = await fake.fetch("https://api.github.com/repos/maintainer/app/pulls/1/reviews", { headers });
    assert.deepStrictEqual(await reviews.json(), []);
    const merge = await fake.fetch("https://api.github.com/repos/maintainer/app/pulls/1/merge", { method: "PUT", headers, body: JSON.stringify({ merge_method: "fast-forward" }) });
    assert.strictEqual(merge.status, 422);
    const pull = await fake.fetch("https://api.github.com/repos/maintainer/app/pulls/1", { headers });
    assert.strictEqual(((await pull.json()) as { readonly state: string }).state, "open");
    const pending = await fake.fetch("https://api.github.com/repos/maintainer/app/pulls/1/reviews", { method: "POST", headers, body: JSON.stringify({ body: "draft notes" }) });
    assert.strictEqual(pending.status, 200);
    assert.strictEqual(((await pending.json()) as { readonly state: string }).state, "PENDING");
  });
});
