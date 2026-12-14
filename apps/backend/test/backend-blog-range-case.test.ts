// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { parsedRange } from "../src/blog/body.ts";

describe("blog media range header", () => {
  it("reads the range unit in either case", () => {
    expect(parsedRange("bytes=0-9", 100)).toEqual({ offset: 0, length: 10 });
    expect(parsedRange("Bytes=0-9", 100)).toEqual({ offset: 0, length: 10 });
    expect(parsedRange("BYTES=-10", 100)).toEqual({ offset: 90, length: 10 });
  });

  it("still ignores another unit and a malformed range", () => {
    expect(parsedRange("items=0-9", 100)).toBeUndefined();
    expect(parsedRange("bytes=0-9,20-29", 100)).toBeUndefined();
    expect(parsedRange(undefined, 100)).toBeUndefined();
  });
});
