// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { NotFound } from "../src/components/NotFound.tsx";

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

it("falls back when the title and way back are blank", () => {
  const host = show(<NotFound title="   " home={{ href: " ", label: "" }} />);
  expect(host.querySelector("h1")?.textContent).toBe("Page not found");
  const back = host.querySelector("a");
  expect(back?.getAttribute("href")).toBe("/");
  expect(back?.textContent).toContain("See open projects");
});
