// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { type Action, useAction } from "../src/screens/security/payments/hooks.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("useAction", () => {
  it(`a rejected action shows the fallback and can run again (spec/frontend/directBountyPrompt.md, "Storage keeps the other leg and never grants settlement authority")`, async () => {
    let action: Action | undefined;
    function Probe() {
      action = useAction();
      return null;
    }
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    act(() => {
      root.render(<Probe />);
    });
    act(() => {
      action?.run(async () => {
        throw new Error("boom");
      });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(action?.busy).toBe(false);
    expect(action?.error).toBe("The wallet request failed.");
    let done = false;
    act(() => {
      action?.run(async () => ({ ok: true as const, value: 1 }), () => {
        done = true;
      });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(done).toBe(true);
    expect(action?.busy).toBe(false);
    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
