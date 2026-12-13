// spec/frontend/blog.md, "Story: Read the blog"; spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Inline } from "../src/screens/blog/BlogBody.tsx";

const htmlOf = (text: string) => renderToStaticMarkup(createElement(Inline, { text }));

describe("blog inline formatting nested inside another mark", () => {
  it("renders a bold or italic link label as emphasis inside the link, not as literal markers", () => {
    const html = htmlOf("[**Bold link**](https://example.com) and [*italic link*](https://example.org)");

    expect(html).toMatch(/<a[^>]*href="https:\/\/example\.com"[^>]*><strong>Bold link<\/strong><\/a>/u);
    expect(html).toMatch(/<a[^>]*href="https:\/\/example\.org"[^>]*><em>italic link<\/em><\/a>/u);
    expect(html).not.toContain("**");
    expect(html).not.toContain("*italic");
  });

  it("renders code and links nested inside emphasis, while code content stays literal", () => {
    const html = htmlOf("**a `code` b** and *[link](https://example.net)* and `**literal**`");

    expect(html).toMatch(/<strong>a <code[^>]*>code<\/code> b<\/strong>/u);
    expect(html).toMatch(/<em><a[^>]*href="https:\/\/example\.net"[^>]*>link<\/a><\/em>/u);
    expect(html).toMatch(/<code[^>]*>\*\*literal\*\*<\/code>/u);
    expect(html).not.toContain("`");
  });
});
