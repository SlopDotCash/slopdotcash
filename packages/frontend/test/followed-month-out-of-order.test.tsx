// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Layer, ManagedRuntime } from "effect";
import * as Http from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { awardsServices } from "../src/screens/funding/awards/awards.vibe";
import { proposedMonth } from "../src/screens/funding/awards/fixtures.ts";
import { useFollowedMonth, useMonthView } from "../src/screens/funding/awards/hooks.ts";
import { lockProject } from "../src/screens/funding/vault/fixtures.ts";

it("keeps the newer allocation sequence after a same-account remount", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const reads: Array<(response: Response) => void> = [];
  const http = Layer.succeed(Http.Fetch, () => new Promise<Response>((resolve) => reads.push(resolve)));
  const runtime = ManagedRuntime.make(Layer.provide(awardsServices(lockProject, proposedMonth.period), http));
  const host = document.createElement("div");
  let root = createRoot(host);
  const commits: string[] = [];
  function Month() {
    const status = useFollowedMonth(runtime, 7, "7").status;
    const sequence = useMonthView(runtime)?.proposal?.allocationSequence;
    const text = status + "/" + (sequence ?? "pending");
    commits.push(text);
    return <p>{text}</p>;
  }
  const answer = (sequence: number) =>
    Response.json({
      ...proposedMonth,
      proposal: { ...proposedMonth.proposal, allocationSequence: sequence },
    });
  try {
    await act(async () => root.render(<Month />));
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => root.render(<Month />));
    await vi.waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => reads[1]?.(answer(4)));
    await vi.waitFor(() => expect(host.textContent).toBe("done/4"));
    await act(async () => reads[0]?.(answer(3)));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(host.textContent, commits.join(" -> ")).toBe("done/4");
  } finally {
    await act(async () => root.unmount());
    await runtime.dispose();
  }
});
