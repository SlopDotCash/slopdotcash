// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CodeBlock } from "../src/components/CodeBlock.tsx";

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

it("does not name the block with a blank label", () => {
  const host = show(<CodeBlock code="value" label="   " aria-label="Recorded value" />);
  const block = host.querySelector('[role="group"]');
  expect(block?.getAttribute("aria-label")).toBe("Recorded value");
  expect(block?.getAttribute("aria-labelledby")).toBeNull();
  expect(host.querySelectorAll("span")).toHaveLength(0);
});
