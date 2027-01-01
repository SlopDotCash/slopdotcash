import { describe, expect, it, vi } from "vitest";
import { mobileHmr } from "../../vite.ts";

// The wake-reconnect client is generated source injected into the dev page.
// Evaluate it with fakes so the fetch/body lifecycle is what gets tested.
function clientSource(): { source: string; epoch: string } {
  const plugin = mobileHmr({ safeAreaOverlay: false, wakeReconnect: true }) as unknown as {
    load: (id: string) => string;
  };
  const source = plugin.load("\0vibestack-mobile-hmr");
  const epoch = /const INITIAL_EPOCH = ("(?:[^"\\]|\\.)*");/.exec(source)?.[1];
  if (!epoch) throw new Error("generated client has no INITIAL_EPOCH");
  return { source, epoch: JSON.parse(epoch) as string };
}

function epochResponse(epoch: string): unknown {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(JSON.stringify({ epoch })));
      controller.close();
    },
  });
  return { ok: true, body };
}

async function runClient(fetchImpl: (url: string, init: { signal: AbortSignal }) => Promise<unknown>) {
  const { source, epoch } = clientSource();
  const reload = vi.fn();
  const handlers = new Map<string, () => void>();
  const documentFake = {
    visibilityState: "visible",
    addEventListener: (type: string, fn: () => void) => handlers.set(type, fn),
    removeEventListener: () => undefined,
  };
  const windowFake = {
    addEventListener: (type: string, fn: () => void) => handlers.set(type, fn),
    removeEventListener: () => undefined,
  };
  const evaluate = new Function("document", "window", "fetch", "location", source.replaceAll("import.meta.hot", "undefined"));
  evaluate(documentFake, windowFake, fetchImpl, { reload });
  handlers.get("visibilitychange")?.();
  return { epoch, reload };
}

async function waitFor(condition: () => boolean, timeoutMs = 9000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error("condition not met in time");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe("mobile HMR wake-epoch check", () => {
  it("aborts a body that hangs after headers and retries instead of wedging checking", async () => {
    let calls = 0;
    let epoch = "";
    const fetchImpl = async (_url: string, init: { signal: AbortSignal }) => {
      calls += 1;
      if (calls > 1) return epochResponse(epoch);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"epoch":'));
          init.signal.addEventListener("abort", () => controller.error(new Error("aborted")), { once: true });
        },
      });
      return { ok: true, body };
    };
    const run = await runClient(fetchImpl);
    epoch = run.epoch;
    // First attempt must be cut by the 2s request timer even though headers
    // already arrived; the 500ms retry then answers with the same epoch.
    await waitFor(() => calls >= 2);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(run.reload).not.toHaveBeenCalled();
  }, 15000);

  it("refuses an oversize epoch body and retries", async () => {
    let calls = 0;
    let epoch = "";
    const fetchImpl = async () => {
      calls += 1;
      if (calls > 1) return epochResponse(epoch);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(70_000).fill(0x20));
          controller.close();
        },
      });
      return { ok: true, body };
    };
    const run = await runClient(fetchImpl);
    epoch = run.epoch;
    await waitFor(() => calls >= 2);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(run.reload).not.toHaveBeenCalled();
  }, 15000);

  it("reloads when the epoch changed", async () => {
    const fetchImpl = async () => epochResponse("a-different-epoch");
    const run = await runClient(fetchImpl);
    await waitFor(() => run.reload.mock.calls.length > 0);
    expect(run.reload).toHaveBeenCalledTimes(1);
  }, 15000);
});
