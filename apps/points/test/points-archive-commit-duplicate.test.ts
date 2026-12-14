// spec/points/localGitObjects.md, "A Git tree or commit read is answered from a local clone only when the answer is certain to equal GitHub's"
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { archiveCommitBatch } from "../src/corrections/reviewed/replay/archiveNativeCommit.ts";

const body = Buffer.from(`tree ${"a".repeat(40)}\nauthor x\n\nmsg\n`);
const id = createHash("sha1").update(`commit ${body.length}\0`).update(body).digest("hex");
const entry = Buffer.concat([Buffer.from(`${id} commit ${body.length}\n`), body, Buffer.from("\n")]);

describe("archived commit batch", () => {
  it("refuses a batch naming one commit twice", () => {
    expect(() => archiveCommitBatch(Buffer.concat([entry, entry]), [id, id])).toThrow();
    expect(archiveCommitBatch(entry, [id])).toEqual([{ sha: id, tree: "a".repeat(40), parents: [] }]);
  });
});
