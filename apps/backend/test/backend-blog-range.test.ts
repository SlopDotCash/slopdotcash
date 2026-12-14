// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { describe, expect, it } from "vitest";
import { parsedRange } from "../src/blog/body.ts";

describe("blog media range header", () => {
  it("answers an empty suffix as unsatisfiable, like a zero suffix", () => {
    expect(parsedRange("bytes=-", 100)).toBe("unsatisfiable");
    expect(parsedRange("bytes=-0", 100)).toBe("unsatisfiable");
    expect(parsedRange("bytes=-10", 100)).toEqual({ offset: 90, length: 10 });
    expect(parsedRange("bytes=0-", 100)).toEqual({ offset: 0, length: 100 });
    expect(parsedRange(undefined, 100)).toBeUndefined();
    expect(parsedRange("items=0-9", 100)).toBeUndefined();
  });
});
