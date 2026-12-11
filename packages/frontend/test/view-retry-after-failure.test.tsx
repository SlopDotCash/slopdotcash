// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Component, type ReactNode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Effect, Layer, ManagedRuntime } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Watch, useView } from "../src/screens/account/useView.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class Boundary extends Component<{ readonly children: ReactNode }, { readonly failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p>failed</p> : this.props.children;
  }
}

describe("a watched view after its watch fails", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  afterEach(async () => {
    await act(() => Promise.resolve(root?.unmount()));
    container?.remove();
    vi.restoreAllMocks();
  });

  it("starts a fresh watch on remount instead of rethrowing the stale failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const runtime = ManagedRuntime.make(Layer.empty);
    let attempts = 0;
    const watch: Watch<string, never> = (show) => {
      attempts += 1;
      return attempts === 1 ? Effect.die(new Error("watch failed")) : show("ready");
    };
    const Probe = () => <p>{useView(runtime, watch) ?? "waiting"}</p>;
    const mount = async () => {
      container = document.createElement("div");
      document.body.append(container);
      root = createRoot(container);
      await act(async () => {
        root?.render(
          <Boundary>
            <Probe />
          </Boundary>,
        );
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      return container.textContent;
    };

    expect(await mount()).toBe("failed");
    await act(() => Promise.resolve(root?.unmount()));
    container?.remove();
    expect(await mount()).toBe("ready");
    expect(attempts).toBe(2);
  });
});
