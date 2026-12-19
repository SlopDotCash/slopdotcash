// spec/fees/buybackRpc.md, "Operator qualification checks the expected Worker and an independent finalized block"
import { describe, expect, it, vi } from "vitest";
import { solanaProbeWorker } from "../src/programs/probeWorker.ts";

interface ProbeRow {
  readonly provider: string;
  readonly mintVerified: boolean;
}

async function probe(mintData: unknown): Promise<ReadonlyArray<ProbeRow>> {
  vi.stubGlobal("fetch", (_endpoint: string, init: { readonly body: string }) => {
    const method = (JSON.parse(init.body) as { readonly method: string }).method;
    const result =
      method === "getGenesisHash"
        ? "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"
        : method === "getSlot"
          ? 10
          : method === "getBlock"
            ? { blockhash: "block", previousBlockhash: "previous" }
            : method === "getAccountInfo"
              ? { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", executable: false, data: mintData } }
              : 0;
    return Promise.resolve(Response.json({ jsonrpc: "2.0", id: 1, result }));
  });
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

describe('solana probe mint verification (spec/fees/buybackRpc.md, "Operator qualification checks the expected Worker and an independent finalized block")', () => {
  it("reports an unverified mint instead of failing when the candidate returns malformed base64", async () => {
    for (const mintData of [["!!!not-base64!!!", "base64"], [12345, "base64"], ["A".repeat(4096), "base64"]]) {
      const rows = await probe(mintData);
      expect(rows.map((row) => row.mintVerified)).toEqual([false, false]);
    }
  });

  it("verifies an 82-byte mint account", async () => {
    const rows = await probe([btoa("x".repeat(82)), "base64"]);
    expect(rows.map((row) => row.mintVerified)).toEqual([true, true]);
  });
});

describe("solana probe body bounds", () => {
  async function workerFetch(request: Request): Promise<Response> {
    const worker = (await import(`data:text/javascript;base64,${btoa(solanaProbeWorker)}`)) as {
      readonly default: { readonly fetch: (request: Request) => Promise<Response> };
    };
    return worker.default.fetch(request);
  }

  it("stops an oversized probe request instead of buffering it whole", async () => {
    let cancelled = false;
    let fetched = false;
    vi.stubGlobal("fetch", () => {
      fetched = true;
      return Promise.resolve(Response.json({}));
    });
    const chunk = new Uint8Array(8192).fill(0x61);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    });
    const response = await workerFetch(
      new Request("https://probe.example/probe", { method: "POST", body, duplex: "half" } as RequestInit),
    );
    expect(response.status).toBe(400);
    expect(cancelled).toBe(true);
    expect(fetched).toBe(false);
  });

  it("reads an oversized RPC answer as invalid instead of buffering it whole", async () => {
    let cancelled = false;
    const chunk = new Uint8Array(256 * 1024).fill(0x61);
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              controller.enqueue(chunk);
            },
            cancel() {
              cancelled = true;
            },
          }),
          { status: 200 },
        ),
      ),
    );
    const response = await workerFetch(
      new Request("https://probe.example/probe", {
        method: "POST",
        body: JSON.stringify({ candidate: "https://candidate.helius-rpc.com/?api-key=x" }),
      }),
    );
    expect(response.status).toBe(200);
    const rows = ((await response.json()) as { readonly rows: ReadonlyArray<{ readonly reads: ReadonlyArray<{ readonly ok: boolean; readonly errorCategory: string | null }> }> }).rows;
    expect(rows[0]?.reads[0]).toMatchObject({ ok: false, errorCategory: "invalid-json" });
    expect(cancelled).toBe(true);
  });
});
