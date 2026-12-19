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

it("keeps the landmark name and current mark", () => {
  const host = show(
    <NavTabs label=" " aria-label="Elsewhere">
      <NavTab href="/projects" current aria-current="date">
        Projects
      </NavTab>
      <NavTab href="/rewards">Rewards</NavTab>
    </NavTabs>,
  );
  expect(host.querySelector("nav")?.getAttribute("aria-label")).toBe("Pages");
  const links = [...host.querySelectorAll("a")];
  expect(links[0]?.getAttribute("aria-current")).toBe("page");
  expect(links[1]?.getAttribute("aria-current")).toBeNull();
  const padded = show(<NavTabs label=" Project pages " />);
  expect(padded.querySelector("nav")?.getAttribute("aria-label")).toBe("Project pages");
});
