// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { retryOnce, useOnce } from "../src/app/hooks.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("a read whose work throws before it starts shows failed and can be retried", async () => {
  const runtime = ManagedRuntime.make(Layer.empty);
  const host = document.createElement("div");
  const root = createRoot(host);
  let shouldThrow = true;
  function Read() {
    const shown = useOnce(runtime, "sync-throw", () => {
      if (shouldThrow) throw new Error("could not build the read");
      return Effect.succeed("ready");
    });
    return shown.status === "failed" ? `failed: ${shown.message}` : shown.status === "done" ? `done: ${shown.value}` : shown.status;
  }
  await act(() => Promise.resolve(root.render(<Read />)));
  expect(host.textContent).toBe("failed: could not build the read");
  shouldThrow = false;
  await act(() => Promise.resolve(retryOnce(runtime, "sync-throw")));
  expect(host.textContent).toBe("done: ready");
  await act(() => Promise.resolve(root.unmount()));
  await runtime.dispose();
});
