// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { ExternalLink } from "../src/components/ExternalLink.tsx";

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

it("keeps the visible words as the name when the label is blank", () => {
  const blank = show(<ExternalLink href="https://example.com" label="  ">Explorer</ExternalLink>);
  expect(blank.querySelector("a")?.getAttribute("aria-label")).toBeNull();
  expect(blank.querySelector("a")?.textContent).toBe("Explorer");
  const named = show(<ExternalLink href="https://example.com" label=" View ">Explorer</ExternalLink>);
  expect(named.querySelector("a")?.getAttribute("aria-label")).toBe("View");
});
