// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { describe, expect, it } from "vitest";
import { parsedRange } from "../src/blog/body.ts";

describe("blog byte range parsing", () => {
  it("keeps the canonical spelling working", () => {
    expect(parsedRange("bytes=0-9", 100)).toEqual({ offset: 0, length: 10 });
    expect(parsedRange("bytes=90-", 100)).toEqual({ offset: 90, length: 10 });
  });

  it("honours the unit in another case and with spacing around the separators", () => {
    expect(parsedRange("Bytes=0-9", 100)).toEqual({ offset: 0, length: 10 });
    expect(parsedRange("BYTES=10-19", 100)).toEqual({ offset: 10, length: 10 });
    expect(parsedRange("bytes= 10 - 19", 100)).toEqual({ offset: 10, length: 10 });
  });

  it("still ignores a header that is not a byte range", () => {
    expect(parsedRange("items=0-9", 100)).toBeUndefined();
    expect(parsedRange(undefined, 100)).toBeUndefined();
  });
});
