// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Pagination } from "../src/components/Pagination.tsx";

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

it("names the pages and their buttons when their words are blank", () => {
  const blank = show(<Pagination state={{ page: 2, pages: 5 }} onSend={() => {}} label=" " backLabel=" " forwardLabel=" " pageLabel={() => " "} />);
  expect(blank.querySelector("nav")?.getAttribute("aria-label")).toBe("Pagination");
  const names = [...blank.querySelectorAll("button")].map((button) => button.getAttribute("aria-label"));
  expect(names).toEqual(["Previous page", "Next page"]);
  expect(blank.querySelector('[role="status"]')?.textContent).toContain("Page 2 of 5");
  const padded = show(<Pagination state={{ page: 2, pages: 5 }} onSend={() => {}} label=" Orders " backLabel=" Back " forwardLabel=" Forward " pageLabel={() => " Second of five "} />);
  expect(padded.querySelector("nav")?.getAttribute("aria-label")).toBe("Orders");
  const paddedNames = [...padded.querySelectorAll("button")].map((button) => button.getAttribute("aria-label"));
  expect(paddedNames).toEqual(["Back", "Forward"]);
  expect(padded.querySelector('[role="status"]')?.textContent).toContain("Second of five");
});
