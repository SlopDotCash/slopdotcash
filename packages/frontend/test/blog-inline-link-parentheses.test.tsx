// @vitest-environment happy-dom
// spec/frontend/blog.md, "Story: Read the blog"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { Inline } from "../src/screens/blog/BlogBody.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("blog inline links", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it("keeps a parenthesised address whole and leaves no stray closing paren", async () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(() =>
      Promise.resolve().then(() =>
        root?.render(<Inline text="See [the prize](https://en.wikipedia.org/wiki/Prize_(economics)) and [docs](https://slop.cash/blog) today" />),
      ),
    );
    const anchors = [...container.querySelectorAll("a")];
    expect(anchors.map((anchor) => anchor.getAttribute("href"))).toEqual([
      "https://en.wikipedia.org/wiki/Prize_(economics)",
      "https://slop.cash/blog",
    ]);
    expect(container.textContent).toBe("See the prize and docs today");
  });
});
