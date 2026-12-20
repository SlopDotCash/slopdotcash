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

it("holds the loading shape for a recorded shape it does not know", () => {
  const host = show(<Skeleton shape={"recorded" as never} label="Loading projects" />);
  expect(host.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("Loading projects");
  const known = show(<Skeleton shape="lines" />);
  expect(known.firstElementChild?.children).toHaveLength(3);
});
