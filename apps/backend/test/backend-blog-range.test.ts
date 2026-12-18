// spec/backend/blog.md, "A stored medium is served at /api/v1/blog/media/<id> with byte ranges to anyone who has its address"
import { describe, expect, it } from "vitest";
import { parsedRange } from "../src/blog/body.ts";

describe("blog media range", () => {
  it("reads the bytes unit case-insensitively", () => {
    expect(parsedRange("bytes=2-5", 10)).toEqual({ offset: 2, length: 4 });
    expect(parsedRange("BYTES=2-5", 10)).toEqual({ offset: 2, length: 4 });
    expect(parsedRange("Bytes=-3", 10)).toEqual({ offset: 7, length: 3 });
    expect(parsedRange("items=0-1", 10)).toBeUndefined();
  });
});
