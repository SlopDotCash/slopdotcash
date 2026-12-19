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

it("reads an unknown share as unknown and still names the bar", () => {
  const unknown = show(<Progress value={Number.NaN} max={0} aria-label=" " />);
  const bar = unknown.querySelector('[role="progressbar"]');
  expect(bar?.getAttribute("aria-label")).toBe("Progress");
  expect(bar?.getAttribute("aria-valuemax")).toBe("100");
  expect(bar?.getAttribute("aria-valuenow")).toBeNull();
  expect(bar?.firstElementChild?.getAttribute("style") ?? "").not.toContain("NaN");
  const done = show(<Progress value={150} max={50} aria-label=" Upload " />);
  const doneBar = done.querySelector('[role="progressbar"]');
  expect(doneBar?.getAttribute("aria-label")).toBe("Upload");
  expect(doneBar?.getAttribute("aria-valuenow")).toBe("50");
  expect(doneBar?.getAttribute("aria-valuemax")).toBe("50");
});
