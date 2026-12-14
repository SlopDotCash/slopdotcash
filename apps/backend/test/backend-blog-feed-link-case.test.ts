// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { plainText } from "../src/blog/feed.ts";

const citation = `spec/frontend/blog.md, "Story: Read the blog"`

describe("plainText", () => {
  it(`reads a blog feed link scheme in any letter case (${citation})`, () => {
    expect(["[guide](https://example.com/a)", "[guide](HTTPS://example.com/a)", "[guide](Https://example.com/a)", "[guide](http://example.com/a)", "**bold**"].map((value) => plainText(value))).toEqual(["guide", "guide", "guide", "[guide](http://example.com/a)", "bold"]);
  })
})
