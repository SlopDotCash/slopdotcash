// @vitest-environment happy-dom
// spec/frontend/blog.md, "Story: Read the blog"
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Inline } from "../src/screens/blog/BlogBody.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  document.body.replaceChildren();
});

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return host;
}

it("keeps a parenthesised address whole and still renders an ordinary link", () => {
  const host = show(<Inline text="See [the article](https://en.wikipedia.org/wiki/Foo_(bar)) and [plain](https://example.com/path)." />);
  const links = [...host.querySelectorAll("a")];
  expect(links.map((link) => link.getAttribute("href"))).toEqual(["https://en.wikipedia.org/wiki/Foo_(bar)", "https://example.com/path"]);
  expect(host.textContent).toBe("See the article and plain.");
});
