// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { describe, expect, it } from "vitest";
import { parsedRange } from "../src/blog/body.ts";

describe("parsedRange unit spelling", () => {
  it("reads a byte range whose unit is capitalised", () => {
    expect(parsedRange("Bytes=0-9", 100)).toEqual({ offset: 0, length: 10 });
    expect(parsedRange("BYTES=10-19", 100)).toEqual({ offset: 10, length: 10 });
  });

  it("still reads a lowercase byte range and refuses other units", () => {
    expect(parsedRange("bytes=0-9", 100)).toEqual({ offset: 0, length: 10 });
    expect(parsedRange("items=0-9", 100)).toBeUndefined();
    expect(parsedRange(undefined, 100)).toBeUndefined();
  });
});
