// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { describe, expect, it } from "vitest";
import { parsedRange } from "../src/blog/body.ts";

describe("blog byte range", () => {
  it("refuses a range against a non-whole or negative size", () => {
    expect(parsedRange("bytes=0-3", Number.NaN)).toBe("unsatisfiable");
    expect(parsedRange("bytes=0-3", -1)).toBe("unsatisfiable");
    expect(parsedRange("bytes=0-3", 2.5)).toBe("unsatisfiable");
    expect(parsedRange("bytes=0-3", 10)).toEqual({ offset: 0, length: 4 });
    expect(parsedRange(undefined, Number.NaN)).toBeUndefined();
    expect(parsedRange("items=0-3", Number.NaN)).toBeUndefined();
  });
});
