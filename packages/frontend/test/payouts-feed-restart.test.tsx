// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, type ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useFeed } from "../src/screens/payouts/feed.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("a payouts feed that starts again after a failure does not keep showing that failure", async () => {
  const runtime = {
    runFork: (effect: Effect.Effect<unknown, unknown>) => Effect.runFork(effect),
  } as unknown as ManagedRuntime.ManagedRuntime<never, unknown>;
  let attempts = 0;
  const follow = () => {
    attempts += 1;
    return attempts === 1 ? Effect.fail(new Error("unavailable")) : Effect.never;
  };
  function Probe() {
    const feed = useFeed(runtime, "payouts:7", follow);
    return <output>{`${feed.settled}/${feed.failed}`}</output>;
  }
  const mount = async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(() => Promise.resolve(root.render(<Probe />)));
    return {
      shown: () => host.textContent ?? "",
      leave: async () => {
        await act(() => Promise.resolve(root.unmount()));
        host.remove();
      },
    };
  };

  let page = await mount();
  await vi.waitFor(() => expect(page.shown()).toBe("true/true"));
  await page.leave();

  page = await mount();
  expect(attempts).toBe(2);
  expect(page.shown()).toBe("false/false");
  await page.leave();
});
