import { describe, expect, it } from "vitest";
import { etagMatches } from "../../remote-cache.ts";

describe("etagMatches", () => {
  it("an ETag containing a comma still matches If-None-Match", () => {
    expect(etagMatches('"a,b", "c"', '"a,b"')).toBe(true);
    expect(etagMatches('W/"a,b"', '"a,b"')).toBe(true);
    expect(etagMatches('"a", "c"', '"a,b"')).toBe(false);
    expect(etagMatches("*", '"a,b"')).toBe(true);
  });
});
