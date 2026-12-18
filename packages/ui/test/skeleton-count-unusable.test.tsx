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

it("a non-finite count shows the shape's usual rows instead of throwing", () => {
  for (const count of [Number.POSITIVE_INFINITY, Number.NaN]) {
    const host = show(<Skeleton shape="lines" count={count} />);
    expect(host.querySelectorAll("span > span")).toHaveLength(3);
  }
});

it("a fractional or negative count shows whole rows only", () => {
  expect(show(<Skeleton shape="lines" count={2.5} />).querySelectorAll("span > span")).toHaveLength(2);
  expect(show(<Skeleton shape="lines" count={-2} />).querySelectorAll("span > span")).toHaveLength(0);
});
