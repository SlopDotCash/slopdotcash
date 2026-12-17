import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { archiveCommitBatch } from "../src/corrections/reviewed/replay/archiveNativeCommit.ts";
function batch(parents: string[]): { data: Uint8Array; id: string } {
  const body = `tree ${"a".repeat(40)}\n${parents.map((parent) => `parent ${parent}\n`).join("")}author A <a@example.com> 0 +0000\n\nmessage\n`;
  const id = createHash("sha1").update(`commit ${body.length}\0`).update(body).digest("hex");
  return { data: new TextEncoder().encode(`${id} commit ${body.length}\n${body}\n`), id };
}
describe("duplicate commit parent", () => {
  it("a commit naming one parent twice is refused", () => {
    const parent = "b".repeat(40);
    const duplicated = batch([parent, parent]);
    expect(() => archiveCommitBatch(duplicated.data, [duplicated.id])).toThrow();
    const single = batch([parent]);
    expect(archiveCommitBatch(single.data, [single.id])[0]?.parents).toEqual([parent]);
  });
});
