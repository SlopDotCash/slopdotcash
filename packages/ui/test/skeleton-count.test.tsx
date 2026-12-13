// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Skeleton } from "../src/index.ts";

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

it('shows the shape\'s own count when the count asked for is not finite (spec/ui/index.md, "Story: One look for every control")', () => {
  for (const count of [Number.POSITIVE_INFINITY, Number.NaN]) {
    const host = show(<Skeleton shape="lines" count={count} label="Loading" />);
    expect(host.querySelectorAll("span[aria-hidden]")).toHaveLength(3);
  }
  const two = show(<Skeleton shape="lines" count={2} label="Loading" />);
  expect(two.querySelectorAll("span[aria-hidden]")).toHaveLength(2);
  const none = show(<Skeleton shape="lines" count={0} label="Loading" />);
  expect(none.querySelectorAll("span[aria-hidden]")).toHaveLength(0);
});
