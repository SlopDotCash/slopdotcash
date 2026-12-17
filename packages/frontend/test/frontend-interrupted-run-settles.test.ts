import { Effect, Layer, ManagedRuntime } from "effect";
import { describe, expect, it, vi } from "vitest";
let store: { subscribe: (n: () => void) => () => void; get: () => unknown } | undefined;
vi.mock("react", () => ({ useSyncExternalStore: (subscribe: never, get: never) => { store = { subscribe, get }; return get(); } }));
import { useRun } from "../src/screens/setup/proposal/run.ts";
describe("interrupted run settles", () => {
  it("an interrupted run settles instead of running forever", async () => {
    const runtime = ManagedRuntime.make(Layer.empty);
    useRun(runtime, "k", () => Effect.interrupt, "fallback");
    const unsubscribe = store!.subscribe(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(store!.get()).toEqual({ status: "failed", message: "fallback" });
    unsubscribe();
  });
});
