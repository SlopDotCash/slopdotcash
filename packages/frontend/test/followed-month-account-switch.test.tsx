// @vitest-environment happy-dom
// spec/frontend/ownerMonthly.md, "Only a current manager edits, and the editor closes at the cutoff"
import { Effect, Layer, ManagedRuntime } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ interrupted: [] as number[] }));

vi.mock("../src/app/hooks.ts", () => ({ messageOf: () => "failed" }));
vi.mock("../src/screens/funding/vault/hooks.ts", () => ({ run: async () => ({ ok: true, value: undefined }) }));
vi.mock("../src/screens/funding/awards/awards.vibe", () => ({
  followAwards: (account: number) => Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(() => state.interrupted.push(account)))),
  watchMonth: () => Effect.never,
  watchAwardOffers: () => Effect.never,
}));

import { useFollowedMonth } from "../src/screens/funding/awards/hooks.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("stops following the previous account when another account subscribes", async () => {
  const runtime = ManagedRuntime.make(Layer.empty);
  const root = createRoot(document.createElement("div"));
  function Follow({ account }: { account: number }) {
    return useFollowedMonth(runtime as never, account, String(account)).status;
  }
  await act(() => Promise.resolve(root.render(<Follow account={1} />)));
  await act(() => Promise.resolve(root.render(<><Follow account={1} /><Follow account={2} /></>)));
  expect(state.interrupted).toEqual([1]);
  await act(() => Promise.resolve(root.unmount()));
  await runtime.dispose();
});
