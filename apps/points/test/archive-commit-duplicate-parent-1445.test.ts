import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { archiveCommitBatch } from "../src/corrections/reviewed/replay/archiveNativeCommit.ts";

function batch(parents: string[]): { data: Uint8Array; id: string } {
  const body = [`tree ${"a".repeat(40)}`, ...parents.map((parent) => `parent ${parent}`), "author A <a@example.com> 0 +0000", "", "message", ""].join("\n");
  const id = createHash("sha1").update(`commit ${body.length}\0`).update(body).digest("hex");
  return { data: new TextEncoder().encode(`${id} commit ${body.length}\n${body}\n`), id };
}

describe("archiveCommitBatch", () => {
  it("refuses a commit naming the same parent twice", () => {
    const parent = "b".repeat(40);
    const { data, id } = batch([parent, parent]);
    expect(() => archiveCommitBatch(data, [id])).toThrow();
  });
  it("still returns an ordinary commit", () => {
    const parent = "b".repeat(40);
    const { data, id } = batch([parent]);
    expect(archiveCommitBatch(data, [id])).toEqual([{ sha: id, tree: "a".repeat(40), parents: [parent] }]);
  });
});
