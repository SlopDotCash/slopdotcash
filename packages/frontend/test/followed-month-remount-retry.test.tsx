// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ count: 0 }));

vi.mock("../src/screens/funding/vault/hooks.ts", () => ({
  run: async () => {
    calls.count += 1;
    return calls.count === 1 ? { ok: false, message: "boom" } : { ok: true, value: undefined };
  },
}));

vi.mock("../src/screens/funding/awards/awards.vibe", () => ({
  followAwards: () => ({}),
  watchAwardOffers: () => ({}),
  watchMonth: () => ({}),
}));

import { useFollowedMonth } from "../src/screens/funding/awards/hooks.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const runtime = {} as never;

function Probe() {
  const followed = useFollowedMonth(runtime, 7, "7");
  return <p>{followed.status}</p>;
}

async function mount() {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => {
    root.render(<Probe />);
  });
  await act(async () => {
    await Promise.resolve();
  });
  return {
    text: () => host.textContent,
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe("followed month remount", () => {
  it("reads again after a failed read when the view remounts for the same account", async () => {
    const first = await mount();
    expect(first.text()).toBe("failed");
    await first.unmount();

    const second = await mount();
    expect(calls.count).toBe(2);
    expect(second.text()).toBe("done");
    await second.unmount();
  });
});
