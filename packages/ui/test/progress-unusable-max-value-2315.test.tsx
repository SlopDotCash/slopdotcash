// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Progress } from "../src/components/Progress.tsx";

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

it("falls back for an unusable maximum and amount", () => {
  const unknown = show(<Progress value={Number.NaN} max={0} aria-label="Upload" />);
  const bar = unknown.querySelector('[role="progressbar"]');
  expect(bar?.getAttribute("aria-valuemax")).toBe("100");
  expect(bar?.getAttribute("aria-valuenow")).toBeNull();
  const full = show(<Progress value={Number.POSITIVE_INFINITY} max={50} aria-label="Upload" />);
  expect(full.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("50");
});
