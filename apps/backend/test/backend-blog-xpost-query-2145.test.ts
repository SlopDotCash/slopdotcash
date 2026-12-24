// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import { describe, expect, it } from "vitest";
import { xPostPattern } from "../src/blog/body.ts";

describe("an X post address carrying its share query", () => {
  it("still shapes a blog block", () => {
    expect(xPostPattern.test("https://x.com/someone/status/1234567890?s=20")).toBe(true);
    expect(xPostPattern.test("https://www.twitter.com/someone/status/1234567890/")).toBe(true);
  });

  it("still shapes the plain address and refuses other hosts or ids", () => {
    expect(xPostPattern.test("https://x.com/someone/status/1234567890")).toBe(true);
    expect(xPostPattern.test("https://example.com/someone/status/1234567890?s=20")).toBe(false);
    expect(xPostPattern.test("https://x.com/someone/status/123abc")).toBe(false);
    expect(xPostPattern.test("http://x.com/someone/status/1234567890")).toBe(false);
  });
});
