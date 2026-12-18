// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { CopyButton } from "../src/components/CopyButton.tsx";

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
  vi.useRealTimers();
});

it("an unusable restAfter still settles back to ready instead of throwing after a successful copy", async () => {
  vi.useFakeTimers();
  for (const restAfter of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
    const host = show(<CopyButton text="0xabc" restAfter={restAfter} onCopy={async () => {}} />);
    const button = host.querySelector("button")!;
    await act(async () => button.click());
    expect(button.dataset.copy).toBe("Copied");
    await act(async () => vi.advanceTimersByTime(2000));
    expect(button.dataset.copy).not.toBe("Copied");
  }
});
