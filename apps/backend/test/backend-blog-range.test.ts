// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { describe, expect, it } from "vitest";
import { parsedRange } from "../src/blog/body.ts";

describe('blog media range (spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part")', () => {
  it("answers an empty suffix as unsatisfiable, not as the whole medium", () => {
    expect(parsedRange("bytes=-", 100)).toBe("unsatisfiable");
    expect(parsedRange("bytes=-0", 100)).toBe("unsatisfiable");
    expect(parsedRange("bytes=-5", 100)).toEqual({ offset: 95, length: 5 });
    expect(parsedRange("bytes=5-", 100)).toEqual({ offset: 5, length: 95 });
    expect(parsedRange(undefined, 100)).toBeUndefined();
  });
});
