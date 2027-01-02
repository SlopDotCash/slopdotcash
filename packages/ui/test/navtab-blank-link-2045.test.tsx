// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { NavTab } from "../src/components/NavTabs.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(node); });
  return host;
}

it("makes no self-link of a blank tab and still names its page", () => {
  const blank = show(<NavTab href="   ">{"   "}</NavTab>);
  expect(blank.querySelector("a")?.getAttribute("href")).toBeNull();
  expect(blank.querySelector("a")?.textContent).toBe("Page");
  const zero = show(<NavTab href="/points" current>{0}</NavTab>);
  expect(zero.querySelector("a")?.getAttribute("href")).toBe("/points");
  expect(zero.querySelector("a")?.textContent).toBe("0");
  expect(zero.querySelector("a")?.getAttribute("aria-current")).toBe("page");
});
