// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Progress } from "../src/components/Progress.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(value: number, max: number) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(<Progress value={value} max={max} aria-label="Upload" />); });
  return host;
}

it("falls back to a usable maximum and treats a NaN value as unknown", () => {
  const zero = show(50, 0);
  expect(zero.querySelector('[role="progressbar"]')?.getAttribute("aria-valuemax")).toBe("100");
  expect(zero.innerHTML).not.toContain("NaN");
  expect(show(50, Number.NaN).innerHTML).not.toContain("NaN");
  expect(show(Number.NaN, 100).innerHTML).not.toContain("NaN");
  expect(show(25, 50).querySelector('[role="progressbar"]')?.getAttribute("aria-valuemax")).toBe("50");
});
