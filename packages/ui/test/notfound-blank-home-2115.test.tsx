// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { NotFound } from "../src/components/NotFound.tsx";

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

it("names a not-found page and its way back when both are blank", () => {
  const blank = show(<NotFound title="   " home={{ href: "   ", label: "   " }}>{0}</NotFound>);
  expect(blank.querySelector("h1")?.textContent).toBe("Page not found");
  expect(blank.querySelector("a")?.getAttribute("href")).toBe("/");
  expect(blank.querySelector("a")?.textContent).toContain("See open projects");
  expect(blank.textContent).toContain("0");
  const real = show(<NotFound title="No such project" home={{ href: "/projects", label: "Projects" }} />);
  expect(real.querySelector("h1")?.textContent).toBe("No such project");
  expect(real.querySelector("a")?.getAttribute("href")).toBe("/projects");
});
