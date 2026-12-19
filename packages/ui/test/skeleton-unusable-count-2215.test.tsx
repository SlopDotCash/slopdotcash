// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Skeleton } from "../src/components/Skeleton.tsx";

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

it("repeats the usual shape for an unusable count and hides a blank label", () => {
  const host = show(<Skeleton shape="lines" count={Number.POSITIVE_INFINITY} label="   " />);
  const placeholder = host.firstElementChild!;
  expect(placeholder.getAttribute("aria-hidden")).toBe("true");
  expect(placeholder.getAttribute("role")).toBeNull();
  expect(placeholder.children).toHaveLength(3);
  const named = show(<Skeleton shape="lines" count={Number.NaN} label=" Loading standings " />);
  const status = named.firstElementChild!;
  expect(status.getAttribute("role")).toBe("status");
  expect(status.getAttribute("aria-label")).toBe("Loading standings");
  expect(status.children).toHaveLength(3);
});
