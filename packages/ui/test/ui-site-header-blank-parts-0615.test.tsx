// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { SiteHeader } from "../src/components/SiteHeader.tsx";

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

it("carries no empty name or navigation row for blank words", () => {
  const blank = show(<SiteHeader aria-label=" " brand=" Logo " nav=" " account=" " />);
  const header = blank.querySelector("header");
  expect(header?.hasAttribute("aria-label")).toBe(false);
  expect(header?.textContent).toBe("Logo");
  expect(header?.querySelectorAll("div")).toHaveLength(1);
  const padded = show(<SiteHeader aria-label=" Site " brand="Logo" nav="Links" />);
  expect(padded.querySelector("header")?.getAttribute("aria-label")).toBe("Site");
  expect(padded.querySelector("header")?.textContent).toContain("Links");
});
