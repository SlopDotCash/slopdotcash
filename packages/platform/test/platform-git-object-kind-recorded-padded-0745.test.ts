// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { gitObjectId, textBytes } from "../src/git/bytes.ts";

describe("git object kind recording spelling", () => {
  it("names a padded git object the same as an ordinary one", () => {
    const body = textBytes("hello\n");
    expect(gitObjectId(" Blob " as never, body)).toBe(gitObjectId("blob", body));
    expect(gitObjectId("COMMIT" as never, body)).toBe(gitObjectId("commit", body));
  });

  it("still names an ordinary git object as before", () => {
    // The well-known empty-blob id.
    expect(gitObjectId("blob", new Uint8Array())).toBe("e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
    expect(gitObjectId("tree", new Uint8Array())).not.toBe(gitObjectId("blob", new Uint8Array()));
  });
});
