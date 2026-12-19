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

it("measures against a whole when the maximum is not usable", () => {
  const unknown = show(<Progress aria-label="Upload" value={Number.NaN} max={0} />);
  const bar = unknown.querySelector('[role="progressbar"]');
  expect(bar?.getAttribute("aria-valuemax")).toBe("100");
  expect(bar?.getAttribute("aria-valuenow")).toBeNull();
  const full = show(<Progress aria-label="Upload" value={150} max={Number.POSITIVE_INFINITY} />);
  expect(full.querySelector('[role="progressbar"]')?.getAttribute("aria-valuemax")).toBe("100");
  expect(full.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("100");
  expect(full.querySelector('[role="progressbar"]')?.firstElementChild?.getAttribute("style")).toContain("scaleX(1)");
  const empty = show(<Progress aria-label="Upload" value={-5} max={-10} />);
  expect(empty.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("0");
  expect(empty.querySelector('[role="progressbar"]')?.firstElementChild?.getAttribute("style")).toContain("scaleX(0)");
});
