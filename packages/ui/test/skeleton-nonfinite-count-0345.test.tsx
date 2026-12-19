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

it("shows its shape when the count is not a finite number", () => {
  const host = show(<Skeleton shape="lines" count={Number.POSITIVE_INFINITY} label=" " aria-hidden={false} />);
  const placeholder = host.firstElementChild;
  expect(placeholder?.getAttribute("aria-hidden")).toBe("true");
  expect(placeholder?.getAttribute("role")).toBeNull();
  expect(placeholder?.children.length).toBe(3);
  const named = show(<Skeleton shape="lines" count={2.9} label=" Loading rows " />);
  expect(named.firstElementChild?.getAttribute("role")).toBe("status");
  expect(named.firstElementChild?.getAttribute("aria-label")).toBe("Loading rows");
  expect(named.firstElementChild?.children.length).toBe(2);
  const unknown = show(<Skeleton shape={"mystery" as never} label="Loading" />);
  expect(unknown.firstElementChild?.children.length).toBe(0);
  expect(unknown.firstElementChild?.getAttribute("aria-label")).toBe("Loading");
});
