// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { NavTab, NavTabs } from "../src/components/NavTabs.tsx";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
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

it("keeps the landmark name and the current page mark", () => {
  const host = show(
    <NavTabs label=" ">
      <NavTab current aria-current={false} href="/projects">
        {" "}
      </NavTab>
    </NavTabs>,
  );
  expect(host.querySelector("nav")?.getAttribute("aria-label")).toBe("Navigation");
  const tab = host.querySelector("a");
  expect(tab?.getAttribute("aria-current")).toBe("page");
  expect(tab?.textContent).toBe("Page");
});
