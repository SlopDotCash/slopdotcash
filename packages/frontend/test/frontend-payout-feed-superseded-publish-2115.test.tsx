// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { useFeed } from "../src/screens/payouts/feed.ts";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  document.body.replaceChildren();
});

it("ignores a superseded follow publishing after the current one", async () => {
  const runtime = ManagedRuntime.make(Layer.empty);
  const publishers: Array<(value: string) => Effect.Effect<void>> = [];
  const follow = (publish: (value: string) => Effect.Effect<void>) =>
    Effect.sync(() => {
      publishers.push(publish);
    });
  let feed: ReturnType<typeof useFeed<string, never, never>> | undefined;
  function Probe() {
    feed = useFeed(runtime, "payouts:test", follow);
    return <span>{`${feed.value ?? ""}:${String(feed.settled)}:${String(feed.failed)}`}</span>;
  }
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<Probe />);
  });
  expect(publishers).toHaveLength(1);
  act(() => {
    feed?.restart();
  });
  expect(publishers).toHaveLength(2);
  act(() => {
    const publish = publishers[1];
    if (publish) Effect.runSync(publish("fresh"));
  });
  expect(host.textContent).toBe("fresh:true:false");
  act(() => {
    const publish = publishers[0];
    if (publish) Effect.runSync(publish("stale"));
  });
  expect(host.textContent).toBe("fresh:true:false");
  act(() => {
    root.unmount();
  });
  await runtime.dispose();
});
