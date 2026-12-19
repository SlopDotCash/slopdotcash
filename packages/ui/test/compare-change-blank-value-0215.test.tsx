// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CompareChange } from "../src/components/CompareChange.tsx";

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

it("reads a blank compared value as no value", () => {
  const host = show(
    <CompareChange
      currentLabel=" "
      proposedLabel=" New "
      changes={[
        { label: " Fee ", current: " ", proposed: " 2 " },
        { label: "Fee", current: "1", proposed: "" },
        { label: " ", current: "a", proposed: "b" },
      ]}
    />,
  );
  expect([...host.querySelectorAll("dt")].map((term) => term.textContent)).toEqual(["Fee", "Fee", "Value"]);
  expect([...host.querySelectorAll("dd")].map((cell) => cell.textContent)).toEqual([
    "Current: —",
    "New: 2",
    "Current: 1",
    "New: —",
    "Current: a",
    "New: b",
  ]);
});
