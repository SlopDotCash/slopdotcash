// spec/frontend/blog.md, "Story: Read the blog"
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Inline } from "../src/screens/blog/BlogBody.tsx";

const htmlOf = (text: string) => renderToStaticMarkup(createElement(Inline, { text }));

describe("blog inline link destination", () => {
  it(`a link whose address carries balanced parentheses keeps the whole address (spec/frontend/blog.md, "Story: Read the blog")`, () => {
    const html = htmlOf("See [PC Tools](https://en.wikipedia.org/wiki/PC_Tools_(Central_Point_Software)) for history.");

    expect(html).toContain('href="https://en.wikipedia.org/wiki/PC_Tools_(Central_Point_Software)"');
    expect(html).not.toContain("</a>)");
  });

  it(`an ordinary link still ends at its closing parenthesis (spec/frontend/blog.md, "Story: Read the blog")`, () => {
    const html = htmlOf("See [the record](https://slop.cash/record) (updated weekly).");

    expect(html).toContain('href="https://slop.cash/record"');
    expect(html).toContain("(updated weekly)");
  });
});
