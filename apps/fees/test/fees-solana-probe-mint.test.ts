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
