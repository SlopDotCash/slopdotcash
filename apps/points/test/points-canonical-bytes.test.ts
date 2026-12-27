// spec/points/census.md, "A base the run cannot decode is not used"
import { describe, expect, it } from "vitest";
import { revivedFromParts, writtenInParts } from "../src/collect/base/canonical.ts";

describe("points base canonical bytes revival", () => {
  it("refuses byte entries the writer never emits instead of wrapping them", () => {
    for (const held of [[256], [-1], [1.5], ["3"], "ab", 7, new Array(2), [0, , 255]]) {
      expect(() => revivedFromParts({ $bytes: held }, [])).toThrow();
    }
  });

  it("still revives an exact written bytes value", () => {
    const written = JSON.parse(writtenInParts({ data: new Uint8Array([0, 127, 255]) }, () => {})) as unknown;
    expect(revivedFromParts(written, [])).toEqual({ data: new Uint8Array([0, 127, 255]) });
  });
});
