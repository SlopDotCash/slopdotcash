// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "../src/git/bytes.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineStoryFlow } from "vibestack/qa";
import { mergeResolutionLineCounts } from "../src/git/lineCounts.ts";
import { runQaStoryFlow } from "../src/testing/qa/flows.ts";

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

describe("runQaStoryFlow thrown value", () => {
  it('reports a flow that throws a circular value as thrown, with evidence, instead of failing to stringify it (spec/app/index.md, "Story: Open a page by its address")', async () => {
    const page = {
      on: () => undefined,
      off: () => undefined,
      goto: () => Promise.resolve(undefined),
      setViewportSize: () => Promise.resolve(undefined),
      url: () => "https://example.test/",
    };
    const flow = defineStoryFlow<{ readonly page: typeof page }>({
      id: "circular-throw",
      title: "Circular throw",
      stories: ["Story: Open a page by its address"],
      run: () => {
        const thrown: Record<string, unknown> = {};
        thrown.self = thrown;
        throw thrown as unknown as Error;
      },
    });
    const evidenceRoot = mkdtempSync(join(tmpdir(), "slop-qa-flow-"));
    let message = "";
    try {
      await runQaStoryFlow(flow, { page }, { evidenceRoot, viewports: [{ name: "desktop", width: 1280, height: 800 }] });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert.match(message, /threw: unknown error/u);
    assert.notMatch(message, /converting circular/iu);
  });
});
