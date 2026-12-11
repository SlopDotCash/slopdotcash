// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/app/runtime.vibe", () => ({
  watchAccountEviction: () => ({}),
}));

import { useOnce } from "../src/app/hooks.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("once cache eviction", () => {
  it("never evicts an entry that is still mounted, so a 65th key starts only its own work", async () => {
    const runtime = ManagedRuntime.make(Layer.empty);
    let starts = 0;
    function Probe({ index }: { index: number }) {
      const shown = useOnce(runtime, `probe:${index}`, () => {
        starts += 1;
        return Effect.succeed(index);
      });
      return <p>{shown.status}</p>;
    }
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const render = async (count: number) => {
      await act(async () => {
        root.render(
          <>
            {Array.from({ length: count }, (_, index) => (
              <Probe key={index} index={index} />
            ))}
          </>,
        );
      });
    };
    try {
      await render(64);
      await vi.waitFor(() => expect(starts).toBe(64));
      await render(65);
      await vi.waitFor(() => expect(host.querySelectorAll("p")).toHaveLength(65));
      await act(async () => {
        await Promise.resolve();
      });
      expect(starts).toBe(65);
    } finally {
      await act(async () => root.unmount());
      host.remove();
      await runtime.dispose();
    }
  });

  it("still evicts the oldest entry once nothing is mounted on it", async () => {
    const runtime = ManagedRuntime.make(Layer.empty);
    let starts = 0;
    function Probe({ index }: { index: number }) {
      const shown = useOnce(runtime, `probe:${index}`, () => {
        starts += 1;
        return Effect.succeed(index);
      });
      return <p>{shown.status}</p>;
    }
    const mounts: Array<() => Promise<void>> = [];
    const mount = async (index: number) => {
      const host = document.body.appendChild(document.createElement("div"));
      const root = createRoot(host);
      await act(async () => root.render(<Probe index={index} />));
      mounts.push(async () => {
        await act(async () => root.unmount());
        host.remove();
      });
    };
    try {
      for (let index = 0; index < 64; index += 1) await mount(index);
      await vi.waitFor(() => expect(starts).toBe(64));
      for (const unmount of mounts.splice(0)) await unmount();
      await mount(64);
      await mount(0);
      await vi.waitFor(() => expect(starts).toBe(66));
      await mount(2);
      await act(async () => {
        await Promise.resolve();
      });
      expect(starts).toBe(66);
    } finally {
      for (const unmount of mounts.splice(0)) await unmount();
      await runtime.dispose();
    }
  });
});
