// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { useOnce } from "../src/app/hooks.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function page() {
  const runtime = ManagedRuntime.make(Layer.empty);
  const root = createRoot(document.createElement("div"));
  let started: number[] = [];
  const onStart = (index: number) => {
    started.push(index);
  };
  function Read({ index }: { index: number }) {
    return useOnce(runtime, `read:${index}`, () => Effect.sync(() => onStart(index))).status;
  }
  return {
    show: async (reads: readonly number[]) => {
      started = [];
      await act(() => Promise.resolve(root.render(reads.map((index) => <Read key={index} index={index} />))));
      return started;
    },
    close: async () => {
      await act(() => Promise.resolve(root.unmount()));
      await runtime.dispose();
    },
  };
}

const reads = (count: number) => Array.from({ length: count }, (_, index) => index);

it("starts only the new read when a page already shows as many reads as the cache keeps", async () => {
  const { show, close } = page();
  expect(await show(reads(64))).toEqual(reads(64));
  expect(await show(reads(65))).toEqual([64]);
  await close();
});

it("starts each read once when one page opens with more reads than the cache keeps", async () => {
  const { show, close } = page();
  expect(await show(reads(70))).toEqual(reads(70));
  await close();
});

it("forgets the oldest reads that are no longer shown", async () => {
  const { show, close } = page();
  await show(reads(70));
  await show([]);
  expect(await show([70])).toEqual([70]);
  expect(await show([7])).toEqual([]);
  expect(await show([6])).toEqual([6]);
  await close();
});
