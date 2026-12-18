// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { useFeed, type Follow } from "../src/screens/payouts/feed.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface Read {
  readonly publish: (value: string) => void;
  readonly fail: () => void;
}

function harness() {
  const runtime = ManagedRuntime.make(Layer.empty);
  const reads: Read[] = [];
  const follow: Follow<string, Error, never> = (publish) =>
    Effect.async<void, Error>((resume) => {
      reads.push({
        publish: (value) => {
          void runtime.runPromise(publish(value));
        },
        fail: () => resume(Effect.fail(new Error("read failed"))),
      });
    });
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  let feed: ReturnType<typeof useFeed<string, Error, never>> | undefined;
  const View = () => {
    feed = useFeed(runtime, "payouts:test", follow);
    return <output>{`${feed.value ?? ""}|${feed.settled}|${feed.failed}`}</output>;
  };
  return {
    reads,
    text: () => host.textContent ?? "",
    feed: () => {
      if (!feed) throw new Error("not mounted");
      return feed;
    },
    mount: async () => {
      await act(() => Promise.resolve(root.render(<View />)));
    },
    unmount: async () => {
      await act(() => Promise.resolve(root.unmount()));
    },
    settle: async () => {
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    },
    dispose: async () => {
      host.remove();
      await runtime.dispose();
    },
  };
}

it("a superseded payouts follow cannot overwrite the current read", async () => {
  const view = harness();
  await view.mount();
  expect(view.reads).toHaveLength(1);

  // A failure from the follow restart() superseded does not fail the current read.
  await act(() => Promise.resolve(view.feed().restart()));
  expect(view.reads).toHaveLength(2);
  view.reads[0]?.fail();
  await view.settle();
  expect(view.text()).toBe("|false|false");
  view.reads[1]?.publish("current");
  await view.settle();
  expect(view.text()).toBe("current|true|false");

  // A late publish from before access was lost does not resurrect the old account's view.
  await act(() => Promise.resolve(view.feed().restart()));
  expect(view.reads).toHaveLength(3);
  await act(() => Promise.resolve(view.feed().publish("signed-out")));
  expect(view.text()).toBe("signed-out|true|false");
  view.reads[2]?.publish("previous-account");
  view.reads[2]?.fail();
  await view.settle();
  expect(view.text()).toBe("signed-out|true|false");
  await view.unmount();
  await view.dispose();
});

it("publishing after unmount does not block a fresh follow on remount", async () => {
  const view = harness();
  await view.mount();
  expect(view.reads).toHaveLength(1);
  const publish = view.feed().publish;
  await view.unmount();
  publish("lost");
  await view.mount();
  expect(view.reads).toHaveLength(2);
  view.reads[1]?.publish("fresh");
  await view.settle();
  expect(view.text()).toBe("fresh|true|false");
  await view.unmount();
  await view.dispose();
});
