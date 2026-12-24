// @vitest-environment happy-dom
// spec/frontend/requests.md, "Only the current request may publish its validated result"
import { Effect, Exit, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

vi.mock("../src/screens/funding/awards/awards.vibe", () => ({
  followAwards: vi.fn(),
  watchMonth: vi.fn(),
  watchAwardOffers: vi.fn(),
}));
vi.mock("../src/screens/funding/vault/hooks.ts", () => ({ run: vi.fn() }));

import { useAwardAction } from "../src/screens/funding/awards/hooks.ts";
import { run } from "../src/screens/funding/vault/hooks.ts";

type RunMock = (
  runtime: ManagedRuntime.ManagedRuntime<never, never>,
  work: Effect.Effect<unknown, unknown, never>,
) => Promise<{ readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly message: string }>;

(run as unknown as { mockImplementation: (fn: RunMock) => void }).mockImplementation(async (runtime, work) => {
  const exit = await runtime.runPromiseExit(work);
  return Exit.isSuccess(exit) ? { ok: true, value: exit.value } : { ok: false, message: "failed" };
});

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  document.body.replaceChildren();
});

it("runs one award action at a time and accepts the next after it settles", async () => {
  const runtime = ManagedRuntime.make(Layer.empty);
  const started: string[] = [];
  const resolvers: Array<(value: string) => void> = [];
  const work = (name: string) =>
    Effect.promise(
      () =>
        new Promise<string>((resolve) => {
          started.push(name);
          resolvers.push(resolve);
        }),
    );
  let action: ReturnType<typeof useAwardAction> | undefined;
  function Probe() {
    action = useAwardAction(runtime as never);
    return <span>{action.busy ? "busy" : "idle"}</span>;
  }
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<Probe />);
  });
  act(() => {
    action?.act(work("first"));
    action?.act(work("second"));
  });
  expect(started).toEqual(["first"]);
  expect(host.textContent).toBe("busy");
  await act(async () => {
    resolvers[0]?.("done");
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(host.textContent).toBe("idle");
  act(() => {
    action?.act(work("third"));
  });
  expect(started).toEqual(["first", "third"]);
  await act(async () => {
    resolvers[1]?.("done");
    await Promise.resolve();
    await Promise.resolve();
  });
  act(() => {
    root.unmount();
  });
  await runtime.dispose();
});
