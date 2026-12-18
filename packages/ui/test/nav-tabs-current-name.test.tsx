// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { NavTab, NavTabs } from "../src/components/NavTabs.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("a current tab keeps aria-current=page and a blank label still names the landmark", () => {
  const host = show(
    <NavTabs label="  " aria-label="">
      <NavTab current aria-current={false} href="/here">
        Here
      </NavTab>
      <NavTab href="/there">There</NavTab>
    </NavTabs>,
  );
  expect(host.querySelector("nav")?.getAttribute("aria-label")).toBe("Navigation");
  const links = host.querySelectorAll("a");
  expect(links[0]?.getAttribute("aria-current")).toBe("page");
  expect(links[1]?.getAttribute("aria-current")).toBeNull();
});

it("a named landmark keeps its label", () => {
  const host = show(
    <NavTabs label="Sections">
      <NavTab href="/there">There</NavTab>
    </NavTabs>,
  );
  expect(host.querySelector("nav")?.getAttribute("aria-label")).toBe("Sections");
});
