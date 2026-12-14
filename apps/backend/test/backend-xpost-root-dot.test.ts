// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import { describe, expect, it } from "vitest";
import { xPostPattern } from "../src/blog/body.ts";

const citation = `spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"`;

describe("xPostPattern", () => {
  it(`reads an X post address spelled with the DNS root dot (${citation})`, () => {
    expect(["https://x.com/ada/status/123", "https://x.com./ada/status/123", "https://twitter.com./ada/status/123", "https://x.com../ada/status/123", "https://x.com.evil.example/ada/status/123", "http://x.com./ada/status/123"].map((value) => xPostPattern.test(value))).toEqual([true, true, true, false, false, false]);
  });
});
