// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { DataState } from "../src/components/DataState.tsx";

let root: Root | undefined;
function show(node: ReactNode) {
  act(() => root?.unmount());
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}
beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

it("a blank retry label still names the retry control", () => {
  for (const retryLabel of ["", "   "]) {
    const host = show(<DataState status="Stale" onRetry={() => {}} retryLabel={retryLabel}>rows</DataState>);
    const button = host.querySelector("button")!;
    expect(button.getAttribute("aria-label")).toBe("Retry");
    expect(button.getAttribute("title")).toBe("Retry");
  }
  const host = show(<DataState status="Stale" onRetry={() => {}} retryLabel="Ask again">rows</DataState>);
  expect(host.querySelector("button")!.getAttribute("aria-label")).toBe("Ask again");
});
