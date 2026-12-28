import { describe, expect, it } from "vitest";
import { gitObjectId } from "../src/git/bytes.ts";

describe("gitObjectId", () => {
  it("refuses a kind outside the supported blob/tree/commit set instead of minting an id for it", () => {
    expect(() => gitObjectId("tag" as never, new Uint8Array())).toThrow(RangeError);
    expect(() => gitObjectId("note" as never, new Uint8Array())).toThrow(RangeError);
  });
  it("named kinds still hash", () => {
    expect(gitObjectId("blob", new Uint8Array())).toMatch(/^[0-9a-f]{40}$/u);
  });
});
