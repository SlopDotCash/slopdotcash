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

it("names the landmark, buttons and page when the labels are blank", () => {
  const host = show(
    <Pagination state={{ page: 2, pages: 5 }} onSend={() => {}} label="  " backLabel=" " forwardLabel="" pageLabel={() => "   "} />,
  );
  expect(host.querySelector("nav")?.getAttribute("aria-label")).toBe("Pagination");
  const buttons = [...host.querySelectorAll("button")];
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(["Previous page", "Next page"]);
  expect(host.querySelector('[role="status"]')?.textContent).toContain("Page 2 of 5");
});
