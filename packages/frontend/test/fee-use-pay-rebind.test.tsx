// @vitest-environment happy-dom
// spec/frontend/feePages.md, "A deposit is received at canonical inclusion and finished only at finality, and a deposit from the tab blocks another for an hour"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime, Stream } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { FeePay } from "../src/screens/fee/payFlow.vibe";
import type { FeeRuntime } from "../src/screens/fee/runtime.vibe";
import { usePay } from "../src/screens/fee/usePay.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const payShowing = (message: string): FeePay =>
  ({
    machine: { changes: Stream.empty, get: () => Effect.succeed(undefined) },
    changes: Stream.make({ message }),
    follow: () => Effect.never,
    tabHidden: () => Effect.void,
  }) as never;

it("shows the current pay object after the prop swaps without a remount", async () => {
  const runtime = ManagedRuntime.make(Layer.empty) as unknown as FeeRuntime;
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const Probe = ({ pay }: { readonly pay: FeePay }) => {
    const { shown } = usePay(runtime, pay);
    return <div>{shown?.message ?? "waiting"}</div>;
  };
  await act(() => Promise.resolve(root.render(<Probe pay={payShowing("shown-a")} />)));
  await vi.waitFor(() => expect(host.textContent).toBe("shown-a"));
  await act(() => Promise.resolve(root.render(<Probe pay={payShowing("shown-b")} />)));
  await vi.waitFor(() => expect(host.textContent).toBe("shown-b"));
  await act(() => Promise.resolve(root.unmount()));
  host.remove();
  await runtime.dispose();
});
