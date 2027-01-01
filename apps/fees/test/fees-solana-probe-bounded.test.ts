// spec/fees/buybackRpc.md, "Operator qualification checks the expected Worker and an independent finalized block"
import { describe, expect, it, vi } from "vitest";
import { solanaProbeWorker } from "../src/programs/probeWorker.ts";

interface ProbeRead {
  readonly method: string;
  readonly ok: boolean;
  readonly errorCategory: string | null;
}

interface ProbeRow {
  readonly provider: string;
  readonly reads: ReadonlyArray<ProbeRead>;
}

async function runProbe(fetchImpl: () => Promise<Response>): Promise<ReadonlyArray<ProbeRow>> {
  vi.stubGlobal("fetch", fetchImpl);
  const worker = (await import(`data:text/javascript;base64,${btoa(solanaProbeWorker)}`)) as {
    readonly default: { readonly fetch: (request: Request) => Promise<Response> };
  };
  const response = await worker.default.fetch(
    new Request("https://probe.example/probe", {
      method: "POST",
      body: JSON.stringify({ candidate: "https://candidate.helius-rpc.com/?api-key=<redacted>" }),
    }),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { readonly rows: ReadonlyArray<ProbeRow> }).rows;
}

describe('solana probe RPC body bound (spec/fees/buybackRpc.md, "Operator qualification checks the expected Worker and an independent finalized block")', () => {
  it("treats an oversize RPC body as invalid-json without draining it", async () => {
    // A syntactically valid JSON-RPC envelope padded past the 1 MiB cap:
    // on the unbounded code this parses and the read reports ok.
    const states: Array<{ pulls: number; cancelled: boolean }> = [];
    const rows = await runProbe(() => {
      const state = { pulls: 0, cancelled: false };
      states.push(state);
      const prefix = new TextEncoder().encode('{"jsonrpc":"2.0","id":1,"result":"');
      const filler = new Uint8Array(64 * 1024).fill(120); // "x"
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          state.pulls += 1;
          if (state.pulls === 1) controller.enqueue(prefix);
          else if (state.pulls <= 33) controller.enqueue(filler); // ~2 MiB total
          else controller.enqueue(new TextEncoder().encode('"}'));
          if (state.pulls > 34) controller.close();
        },
        cancel() {
          state.cancelled = true;
        },
      });
      return Promise.resolve(new Response(stream, { headers: { "content-type": "application/json" } }));
    });
    for (const row of rows) {
      expect(row.reads.length).toBeGreaterThan(0);
      for (const read of row.reads) {
        expect(read.ok).toBe(false);
        expect(read.errorCategory).toBe("invalid-json");
      }
    }
    for (const state of states) {
      expect(state.cancelled).toBe(true);
      expect(state.pulls).toBeLessThanOrEqual(20);
    }
  });

  it("still accepts small legitimate RPC answers", async () => {
    const rows = await runProbe(() =>
      Promise.resolve(Response.json({ jsonrpc: "2.0", id: 1, result: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d" })),
    );
    for (const row of rows) {
      expect(row.reads[0]).toEqual(
        expect.objectContaining({ method: "getGenesisHash", ok: true, errorCategory: null }),
      );
    }
  });
});
