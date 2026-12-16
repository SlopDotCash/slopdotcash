import { describe, expect, it } from "vitest";
import { parseTagFromUrl } from "../../version-check.ts";

describe("parseTagFromUrl", () => {
  it("accepts a trailing slash, query, or fragment after the tag", () => {
    const base = "https://github.com/lalalune/vibestack/releases/tag/v1.2.3";
    expect(parseTagFromUrl(base)).toBe("v1.2.3");
    expect(parseTagFromUrl(`${base}/`)).toBe("v1.2.3");
    expect(parseTagFromUrl(`${base}?foo=1`)).toBe("v1.2.3");
    expect(parseTagFromUrl(`${base}#notes`)).toBe("v1.2.3");
  });
  it("rejects a non-semver tag", () => {
    expect(parseTagFromUrl("https://github.com/lalalune/vibestack/releases/tag/nightly/")).toBeUndefined();
  });
});
