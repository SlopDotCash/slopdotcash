import { describe, expect, it, vi } from "vitest";
vi.mock("react", () => {
  let state: unknown;
  let ref: { current: unknown } | undefined;
  return {
    useState: (initial: unknown) => {
      state ??= initial;
      return [state, (next: unknown) => { state = next; }];
    },
    useRef: (initial: unknown) => (ref ??= { current: initial }),
  };
});
vi.mock("../src/wallets/bounty/paymentCase.vibe", () => ({ BountyRefused: class BountyRefused extends Error {} }));
import { useAction } from "../src/screens/security/payments/hooks.ts";
describe("action rejection settles", () => {
  it("a rejected action clears busy and shows its message", async () => {
    const action = useAction();
    action.run(() => Promise.reject(new Error("boom")));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const settled = useAction();
    expect(settled.busy).toBe(false);
    expect(settled.error).toBe("boom");
  });
});
