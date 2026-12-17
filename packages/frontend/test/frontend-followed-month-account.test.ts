import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
const captures: Array<{ subscribe: (notify: () => void) => () => void; get: () => unknown }> = [];
const calls: Array<[number, string]> = [];
const interrupted: string[] = [];
vi.mock("react", () => ({
  useState: (initial: unknown) => [initial, () => undefined],
  useSyncExternalStore: (subscribe: never, get: never) => {
    captures.push({ subscribe, get });
    return get();
  },
}));
vi.mock("../src/app/hooks.ts", () => ({ messageOf: (cause: unknown) => String(cause) }));
vi.mock("../src/screens/funding/vault/hooks.ts", () => ({ run: async () => ({ ok: true, value: undefined }) }));
vi.mock("../src/screens/funding/awards/awards.vibe", async () => {
  const { Effect: Eff } = await import("effect");
  return {
    followAwards: (account: number, githubId: string) => {
      calls.push([account, githubId]);
      return Eff.never.pipe(Eff.onInterrupt(() => Eff.sync(() => interrupted.push(githubId))));
    },
    watchAwardOffers: () => Eff.never,
    watchMonth: () => Eff.never,
  };
});
import { useFollowedMonth } from "../src/screens/funding/awards/hooks.ts";
describe("followed month account", () => {
  it("the same account under another github id follows that id instead", async () => {
    const runtime = { runFork: (effect: never) => Effect.runFork(effect) } as never;
    useFollowedMonth(runtime, 1, "111");
    captures.at(-1)?.subscribe(() => undefined);
    useFollowedMonth(runtime, 1, "222");
    captures.at(-1)?.subscribe(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toContainEqual([1, "222"]);
    expect(interrupted).toContain("111");
  });
});
