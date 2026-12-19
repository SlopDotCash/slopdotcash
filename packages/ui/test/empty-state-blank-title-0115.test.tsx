// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { EmptyState } from "../src/components/EmptyState.tsx";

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

it("says nothing is here when its title is blank", () => {
  const blank = show(<EmptyState title=" "> </EmptyState>);
  expect(blank.querySelector("p")?.textContent).toBe("Nothing here yet");
  expect(blank.textContent).toBe("Nothing here yet");
  const padded = show(<EmptyState title=" No orders "> New order </EmptyState>);
  expect(padded.querySelector("p")?.textContent).toBe("No orders");
  expect(padded.textContent).toContain("New order");
});
