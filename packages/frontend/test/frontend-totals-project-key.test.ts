import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
const captures: Array<{ subscribe: (notify: () => void) => () => void; get: () => unknown }> = [];
const follows = new Map<string, (totals: never) => Effect.Effect<void>>();
vi.mock("react", () => ({
  useSyncExternalStore: (subscribe: never, get: never) => {
    captures.push({ subscribe, get });
    return get();
  },
}));
vi.mock("../src/app/hooks.ts", () => ({ run: async () => ({ ok: true, value: undefined }), useAction: () => ({}), useOnce: () => undefined }));
vi.mock("../src/screens/funding/vault/funding.vibe", async () => {
  const { Effect: Eff } = await import("effect");
  return {
    followTotals: (projectId: string, publish: never) => {
      follows.set(projectId, publish);
      return Eff.never;
    },
    reloadTotals: () => Eff.never,
    watchOffers: () => Eff.never,
  };
});
vi.mock("../src/screens/funding/vault/pageVisibility.ts", () => ({ pageHidden: () => false }));
import { useTotals } from "../src/screens/funding/vault/hooks.ts";
describe("totals project key", () => {
  it("totals for another project do not show the first project's totals", () => {
    const runtime = { runFork: (effect: never) => Effect.runFork(effect) } as never;
    useTotals(runtime, "project-a");
    const first = captures.at(-1);
    first?.subscribe(() => undefined);
    const publish = follows.get("project-a");
    if (publish) Effect.runSync(publish({ label: "a" } as never));
    expect(first?.get()).toEqual({ label: "a" });
    useTotals(runtime, "project-b");
    const second = captures.at(-1);
    second?.subscribe(() => undefined);
    expect(follows.has("project-b")).toBe(true);
    expect(second?.get()).toBeUndefined();
  });
});
