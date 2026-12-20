// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Skeleton } from "../src/components/Skeleton.tsx";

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

it("shows the default rows for a non-finite count instead of crashing", () => {
  const fallback = show(<Skeleton shape="lines" count={Number.POSITIVE_INFINITY} />);
  expect(fallback.firstElementChild?.children).toHaveLength(3);
  const two = show(<Skeleton shape="lines" count={2} />);
  expect(two.firstElementChild?.children).toHaveLength(2);
});
