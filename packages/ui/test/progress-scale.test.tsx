// @vitest-environment happy-dom
// spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Progress } from "../src/components/Progress.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: React.ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("a progress amount with no usable scale is indeterminate, never a NaN bar", () => {
  for (const props of [
    { value: 5, max: 0 },
    { value: 5, max: -10 },
    { value: 5, max: Number.NaN },
    { value: Number.NaN, max: 100 },
  ]) {
    const host = show(<Progress aria-label="Work" {...props} />);
    const bar = host.querySelector('[role="progressbar"]');
    expect(bar?.getAttribute("aria-valuenow")).toBeNull();
    expect(bar?.getAttribute("aria-valuemax")).toBe("100");
    expect(host.innerHTML).not.toContain("NaN");
  }
  const host = show(<Progress aria-label="Work" value={25} max={100} />);
  expect(host.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("25");
  expect(host.innerHTML).toContain("scaleX(0.25)");
});
