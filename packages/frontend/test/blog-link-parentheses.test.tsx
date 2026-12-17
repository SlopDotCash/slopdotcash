// @vitest-environment happy-dom
// spec/frontend/blog.md, "Story: Read the blog"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { Inline } from "../src/screens/blog/BlogBody.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("blog inline links", () => {
  it("keeps parentheses that belong to the linked address", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    act(() => {
      root.render(<Inline text="See [the article](https://en.wikipedia.org/wiki/Foo_(bar)) for details." />);
    });
    const link = host.querySelector("a");
    expect(link?.getAttribute("href")).toBe("https://en.wikipedia.org/wiki/Foo_(bar)");
    expect(host.textContent).toBe("See the article for details.");
    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
