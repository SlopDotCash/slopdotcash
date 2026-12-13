// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { Request } from "miniflare";
import { sha256Of } from "../src/git/bytes.ts";
import { mergeResolutionLineCounts } from "../src/git/lineCounts.ts";
import { providerFake } from "../src/testing/providers.ts";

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

describe("providerFake token cap", () => {
  it('refuses a call whose max_tokens is not a positive whole number (spec/slopbot/review.md, "Each call is recorded free, and only a Surplus spending denial blocks the route")', async () => {
    const fake = providerFake();
    const call = (maxTokens: number) => fake.handler(new Request("https://api.surplusintelligence.ai/anthropic/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "m", max_tokens: maxTokens, messages: [{ role: "user", content: "hi" }] }),
    }));
    assert.strictEqual((await call(-1)).status, 400);
    assert.strictEqual((await call(1.5)).status, 400);
    assert.strictEqual((await call(0)).status, 400);
    assert.strictEqual((await call(10)).status, 500);
    assert.strictEqual(fake.calls.length, 1);
  });
});
