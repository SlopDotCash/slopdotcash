// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Skeleton } from "../src/components/Skeleton.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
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

it("shows the shape's own count when the count is not finite instead of throwing or vanishing", () => {
  for (const count of [Number.NaN, Number.POSITIVE_INFINITY]) {
    const host = show(<Skeleton shape="lines" count={count} />);
    expect(host.querySelectorAll(":scope > span > span")).toHaveLength(3);
  }
});

it("floors a fractional count so the last line is still the short one", () => {
  const host = show(<Skeleton shape="lines" count={2.5} />);
  const bars = host.querySelectorAll(":scope > span > span");
  expect(bars).toHaveLength(2);
  expect(bars[1]?.className).toContain("w-2/3");
});
