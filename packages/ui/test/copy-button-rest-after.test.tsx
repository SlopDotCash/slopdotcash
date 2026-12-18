// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { CopyButton } from "../src/index.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;
function show(node: ReactNode) {
  act(() => { root?.unmount(); });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}
beforeAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.replaceChildren(); });
afterAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = previous; });

it("an unusable restAfter falls back to the default rest instead of never resting", async () => {
  const originalTimeout = AbortSignal.timeout.bind(AbortSignal);
  const delays: number[] = [];
  Object.assign(AbortSignal, {
    timeout: (ms: number) => { delays.push(ms); return new AbortController().signal; },
  });
  try {
    for (const restAfter of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      const host = show(<CopyButton text="value" restAfter={restAfter} onCopy={() => Promise.resolve()} />);
      const button = host.querySelector<HTMLButtonElement>("button")!;
      await act(async () => { button.click(); await Promise.resolve(); });
      expect(button.getAttribute("data-copy")).toBe("Copied");
    }
    expect(delays).toEqual([2000, 2000, 2000]);
  } finally {
    Object.assign(AbortSignal, { timeout: originalTimeout });
  }
});
