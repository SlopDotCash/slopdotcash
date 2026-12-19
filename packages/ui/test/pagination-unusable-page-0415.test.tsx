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

it("holds an unusable page inside its list", () => {
  const past = show(<Pagination state={{ page: 99, pages: 5 }} onSend={() => {}} />);
  expect(past.textContent).toContain("5 / 5");
  const pastButtons = [...past.querySelectorAll("button")];
  expect(pastButtons[0]?.disabled).toBe(false);
  expect(pastButtons[1]?.disabled).toBe(true);
  const fractional = show(<Pagination state={{ page: Number.NaN, pages: 2.9 }} onSend={() => {}} />);
  expect(fractional.textContent).toContain("1 / 2");
  const endless = show(<Pagination state={{ page: 1, pages: Number.POSITIVE_INFINITY }} onSend={() => {}} />);
  expect(endless.querySelector("nav")).toBeNull();
});
