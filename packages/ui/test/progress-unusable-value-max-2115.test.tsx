// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Progress } from "../src/components/Progress.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(node); });
  return host;
}

it("keeps a progress bar indeterminate when its amount or whole is unusable", () => {
  const broken = show(<Progress aria-label="Upload" value={Number.NaN} max={0} />);
  const bar = broken.querySelector('[role="progressbar"]');
  expect(bar?.getAttribute("aria-valuemax")).toBe("100");
  expect(bar?.getAttribute("aria-valuenow")).toBeNull();
  expect(broken.innerHTML).not.toContain("NaN");
  const full = show(<Progress aria-label="Upload" value={150} max={50} />);
  expect(full.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("50");
  expect(full.querySelector('[role="progressbar"]')?.getAttribute("aria-valuemax")).toBe("50");
});
