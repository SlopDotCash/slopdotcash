// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { describe, expect, it } from "vitest";
import { parsedRange } from "../src/blog/body.ts";

describe("spec/backend/blog.md, \"An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part\" — blog media byte ranges", () => {
  it("reads the bytes unit whatever ASCII case the Range header spells it in", () => {
    expect(parsedRange("bytes=0-9", 100)).toEqual({ offset: 0, length: 10 });
    expect(parsedRange("Bytes=0-9", 100)).toEqual({ offset: 0, length: 10 });
    expect(parsedRange("BYTES=-10", 100)).toEqual({ offset: 90, length: 10 });
    expect(parsedRange("Bytes=100-", 100)).toBe("unsatisfiable");
    expect(parsedRange("items=0-9", 100)).toBeUndefined();
    expect(parsedRange("byteſ=0-9", 100)).toBeUndefined();
  });

  it("serves the whole medium for a multi-range or internally spaced header, and trims outer whitespace", () => {
    expect(parsedRange("bytes=0-9,20-29", 100)).toBeUndefined();
    expect(parsedRange("bytes =0-9", 100)).toBeUndefined();
    expect(parsedRange("bytes= 0-9", 100)).toBeUndefined();
    expect(parsedRange("bytes=0 -9", 100)).toBeUndefined();
    expect(parsedRange(" bytes=0-9 ", 100)).toEqual({ offset: 0, length: 10 });
  });
});
