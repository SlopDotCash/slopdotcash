// spec/frontend/blog.md, "Story: Read the blog"
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Inline } from "../src/screens/blog/BlogBody.tsx";

const rendered = (text: string) => renderToStaticMarkup(createElement(Inline, { text }));

describe("blog inline links", () => {
  it("keeps a balanced parenthesised segment inside an https link", () => {
    const html = rendered("See [Foo](https://en.wikipedia.org/wiki/Foo_(bar)) for details.");
    expect(html).toContain('href="https://en.wikipedia.org/wiki/Foo_(bar)"');
    expect(html).toContain(">Foo</a> for details.");
  });

  it("still reads a plain https link and leaves an unclosed one as text", () => {
    expect(rendered("See [docs](https://example.com/path) end.")).toContain('href="https://example.com/path"');
    expect(rendered("See [docs](https://example.com/a_(b) end.")).not.toContain("<a ");
  });
});
