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

it("waits on a NaN value and reads against 100 when the maximum is unusable", () => {
  const waiting = show(<Progress aria-label="Upload" value={Number.NaN} />);
  const bar = waiting.querySelector('[role="progressbar"]')!;
  expect(bar.getAttribute("aria-valuenow")).toBeNull();
  expect(bar.getAttribute("data-state")).toBe("indeterminate");
  const zeroMax = show(<Progress aria-label="Upload" value={50} max={0} />);
  const read = zeroMax.querySelector('[role="progressbar"]')!;
  expect(read.getAttribute("aria-valuemax")).toBe("100");
  expect(read.getAttribute("aria-valuenow")).toBe("50");
  expect((read.firstElementChild as HTMLElement).style.transform).toBe("scaleX(0.5)");
});
