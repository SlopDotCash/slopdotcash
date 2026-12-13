// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { describe, expect, it } from "vitest";
import { parsedRange } from "../src/blog/body.ts";

describe('blog medium range unit (spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part")', () => {
  it("answers a capitalised bytes unit with the same range as the lowercase unit", () => {
    expect(parsedRange("bytes=0-99", 1000)).toEqual({ offset: 0, length: 100 });
    expect(parsedRange("Bytes=0-99", 1000)).toEqual({ offset: 0, length: 100 });
    expect(parsedRange("BYTES=-500", 1000)).toEqual({ offset: 500, length: 500 });
    expect(parsedRange("items=0-99", 1000)).toBeUndefined();
    expect(parsedRange("bytes=0-99,200-299", 1000)).toBeUndefined();
  });
});
