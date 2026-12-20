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

it("reads a NaN value as unknown instead of a NaN fill", () => {
  const host = show(<Progress value={Number.NaN} max={100} aria-label="Confidence" />);
  const bar = host.querySelector('[role="progressbar"]');
  expect(bar?.getAttribute("aria-valuenow")).toBeNull();
  expect(bar?.getAttribute("data-state")).toBe("indeterminate");
  expect(host.querySelector("div")?.getAttribute("style") ?? "").not.toContain("NaN");
});

it("reads a zero or negative maximum as an empty bar out of 100", () => {
  const zero = show(<Progress value={0} max={0} aria-label="Parts sent" />);
  const zeroBar = zero.querySelector('[role="progressbar"]');
  expect(zeroBar?.getAttribute("aria-valuemax")).toBe("100");
  expect(zeroBar?.getAttribute("aria-valuenow")).toBe("0");
  const negative = show(<Progress value={5} max={-10} aria-label="Parts sent" />);
  expect(negative.querySelector('[role="progressbar"]')?.getAttribute("aria-valuemax")).toBe("100");
  expect(negative.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("5");
});
